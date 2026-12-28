-- A company keeps seeing the Porter Request it answered after the request closes,
-- so a picked offer shows which trek it is for. The picked company's managers are
-- told the Host will call their contact: they have no way to reach the Host.

create function public.offered_on_request(p_request bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from porter_offers o where o.request_id = p_request and is_company_manager(o.company_id));
$$;
grant execute on function public.offered_on_request(bigint) to authenticated;

drop policy "see porter requests" on public.porter_requests;
-- The Host, Staff, any company's managers while it is open, and afterwards the companies that answered it.
create policy "see porter requests" on public.porter_requests for select
  using (public.is_host(event_id) or public.is_staff() or (status = 'open' and public.manages_any_company())
         or public.offered_on_request(id));

create or replace function public.respond_porter_offer(p_offer bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  o porter_offers%rowtype;
  r porter_requests%rowtype;
  e events%rowtype;
begin
  select * into o from porter_offers where id = p_offer;
  if not found then raise exception 'Offer not found'; end if;
  select * into r from porter_requests where id = o.request_id for update;
  select * into e from events where id = r.event_id;
  if e.host_id <> auth.uid() then raise exception 'Only the host can answer this offer'; end if;
  select * into o from porter_offers where id = p_offer for update;
  if o.status <> 'open' or r.status <> 'open' then raise exception 'This offer was already answered'; end if;

  if p_accept is not true then
    update porter_offers set status = 'declined', decided_at = now() where id = p_offer;
    return;
  end if;
  update porter_offers set status = 'accepted', decided_at = now() where id = p_offer;
  update porter_offers set status = 'lapsed', decided_at = now() where request_id = r.id and status = 'open';
  update porter_requests set status = 'filled', accepted_offer = p_offer, decided_at = now() where id = r.id;
  perform notify(m.user_id, 'company', e.id, left('Your porters were picked for ' || e.title, 200),
                 left('The Host will call ' || o.contact_name || ' to settle the details. They pay the porters directly.', 300))
  from company_managers m where m.company_id = o.company_id;
end $$;
