-- Slice 11c: Porter Requests.
--
-- A Host asks for a number of Porters for the Event's dates. Staff find the
-- Porters and confirm each one's name and phone number. The group pays the
-- Porters directly: no money goes through Vailo. Porters have no account,
-- aren't in the chat and don't count toward Group size.
--
-- Like a Stay Request, it is cancelled on its own when the dates or the
-- Route change or the Event is cancelled, and Staff ring the Porters if they
-- had already been arranged.

create table public.porter_requests (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  porters integer not null check (porters between 1 and 10),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'asked' check (status in ('asked', 'confirmed', 'declined', 'cancelled')),
  reason text check (reason is null or char_length(reason) <= 300),
  needs_call boolean not null default false,
  asked_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id)
);
create index porter_requests_event_idx on public.porter_requests (event_id, created_at desc);
create unique index porter_requests_one_open on public.porter_requests (event_id) where status in ('asked', 'confirmed');

-- Who is coming, as Staff confirmed them. Visible to the group so they can
-- meet and pay them; not to anyone else.
create table public.porters (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.porter_requests (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (char_length(phone) between 6 and 30)
);
create index porters_request_idx on public.porters (request_id);

alter table public.porter_requests enable row level security;
alter table public.porters enable row level security;
create policy "the group and staff" on public.porter_requests for select using (
  public.is_host(event_id) or public.is_going(event_id) or public.is_event_guide(event_id) or public.is_staff()
);
create policy "the group and staff" on public.porters for select using (
  exists (
    select 1 from porter_requests r where r.id = request_id
      and (public.is_host(r.event_id) or public.is_going(r.event_id) or public.is_event_guide(r.event_id) or public.is_staff())
  )
);
grant select on public.porter_requests, public.porters to authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent',
  'guide_changed', 'removed', 'cancelled', 'member_left', 'place_free',
  'request_new', 'request_approved', 'request_declined',
  'attendance_due', 'review_due', 'review_received', 'strike', 'sanction', 'appeal_decided',
  'sanction_lifted', 'medical_released', 'id_reviewed',
  'plan_suggested', 'suggestion_decided', 'stay_decided', 'porters_decided'
));

create function public.ask_for_porters(p_event text, p_porters int, p_note text default '') returns bigint
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  new_id bigint;
begin
  perform check_standing('post');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can ask for porters'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if not e.route_pack then raise exception 'Asking for porters comes with the Route Pack'; end if;
  if current_date > e.start_date - 5 then
    raise exception 'It is too late to ask through Vailo: the trek starts in under 5 days. Your guide or teahouse can usually find porters.';
  end if;
  if p_porters < 1 or p_porters > 10 then raise exception 'Ask for between 1 and 10 porters.'; end if;
  if exists (select 1 from porter_requests where event_id = p_event and status in ('asked', 'confirmed')) then
    raise exception 'There is already a porter request for this trek. Cancel it first.';
  end if;
  insert into porter_requests (event_id, porters, note, asked_by)
  values (p_event, p_porters, left(btrim(coalesce(p_note, '')), 300), auth.uid())
  returning id into new_id;
  return new_id;
end $$;

create function public.cancel_porter_request(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  r porter_requests%rowtype;
begin
  select * into r from porter_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if not is_host(r.event_id) then raise exception 'Only the host can cancel it'; end if;
  if r.status not in ('asked', 'confirmed') then raise exception 'This request is already closed'; end if;
  update porter_requests set status = 'cancelled', reason = 'The host cancelled it.',
    needs_call = (r.status = 'confirmed'), decided_at = now()
  where id = p_id;
end $$;

-- Staff confirm with each Porter's name and phone, or say no one is free.
create function public.decide_porter_request(p_id bigint, p_porters jsonb, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare
  r porter_requests%rowtype;
  e events%rowtype;
  confirmed boolean := p_porters is not null and jsonb_array_length(p_porters) > 0;
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  select * into r from porter_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'asked' then raise exception 'This request was already dealt with'; end if;
  if confirmed and jsonb_array_length(p_porters) <> r.porters then
    raise exception 'The host asked for % porters. Add a name and phone for each.', r.porters;
  end if;
  select * into e from events where id = r.event_id;
  if confirmed then
    insert into porters (request_id, name, phone)
    select p_id, btrim(x ->> 'name'), btrim(x ->> 'phone') from jsonb_array_elements(p_porters) x;
  end if;
  update porter_requests set
    status = case when confirmed then 'confirmed' else 'declined' end,
    reason = case when confirmed then null else nullif(left(btrim(coalesce(p_reason, '')), 300), '') end,
    decided_at = now(), decided_by = auth.uid()
  where id = p_id;
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), case when confirmed then 'porters_confirmed' else 'porters_declined' end, 'porter_request', p_id::text,
          e.title || coalesce(', ' || nullif(btrim(p_reason), ''), ''));
  perform notify(e.host_id, 'porters_decided', e.id,
    case when confirmed then r.porters || case when r.porters = 1 then ' porter is' else ' porters are' end || ' coming on ' || e.title
         else 'We could not find porters for ' || e.title end,
    case when confirmed then 'Their names and phone numbers are on the trek page. The group pays them directly.'
         else coalesce(nullif(btrim(p_reason), '') || '. ', '') || 'Your guide or a teahouse can often help.' end);
end $$;

create function public.porters_cancel_rung(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  update porter_requests set needs_call = false where id = p_id and needs_call;
  if not found then raise exception 'Nothing to ring about'; end if;
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), 'porters_cancel_rung', 'porter_request', p_id::text, '');
end $$;

revoke execute on function public.ask_for_porters(text, int, text) from public, anon;
revoke execute on function public.cancel_porter_request(bigint) from public, anon;
revoke execute on function public.decide_porter_request(bigint, jsonb, text) from public, anon;
revoke execute on function public.porters_cancel_rung(bigint) from public, anon;
grant execute on function public.ask_for_porters(text, int, text) to authenticated;
grant execute on function public.cancel_porter_request(bigint) to authenticated;
grant execute on function public.decide_porter_request(bigint, jsonb, text) to authenticated;
grant execute on function public.porters_cancel_rung(bigint) to authenticated;

-- Dates, Route or a cancelled Event: Porter Requests follow, as Stay Requests do.
create or replace function public.stays_follow_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  why text;
begin
  why := case
    when new.status <> 'open' and old.status = 'open' then 'The trek was cancelled.'
    when (new.start_date, new.end_date) is distinct from (old.start_date, old.end_date) then 'The dates changed.'
    when (new.route_key, new.route_variant) is distinct from (old.route_key, old.route_variant) then 'The route changed.'
  end;
  if why is not null then
    update stay_requests set status = 'cancelled', reason = why, needs_call = (status = 'confirmed'), decided_at = now()
    where event_id = new.id and status in ('asked', 'confirmed');
    -- Porters walk the whole trek, so another way in on the same Route doesn't change their job.
    if why <> 'The route changed.' or new.route_key is distinct from old.route_key then
      update porter_requests set status = 'cancelled', reason = why, needs_call = (status = 'confirmed'), decided_at = now()
      where event_id = new.id and status in ('asked', 'confirmed');
    end if;
  elsif new.plan_updated_at is distinct from old.plan_updated_at then
    update stay_requests r set status = 'cancelled', reason = 'The Trek Plan moved this night somewhere else.',
      needs_call = (r.status = 'confirmed'), decided_at = now()
    where r.event_id = new.id and r.status in ('asked', 'confirmed')
      and not exists (
        select 1 from event_nights n join teahouses t on t.stop_id = n.stop_id
        where n.event_id = r.event_id and n.night = r.night and t.id = r.teahouse_id
      );
  end if;
  return null;
end $$;

-- The trial counts Porter Requests too.
drop function public.route_pack_trial();
create function public.route_pack_trial()
returns table (
  event_id text,
  title text,
  route_key text,
  start_date date,
  going bigint,
  opened bigint,
  saved_offline bigint,
  stay_requests bigint,
  porter_requests bigint
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.route_key, e.start_date,
         (select count(*) from memberships m where m.event_id = e.id and m.status = 'going'),
         (select count(*) from route_pack_uses u where u.event_id = e.id and u.kind = 'opened'),
         (select count(*) from route_pack_uses u where u.event_id = e.id and u.kind = 'saved_offline'),
         (select count(*) from stay_requests s where s.event_id = e.id),
         (select count(*) from porter_requests p where p.event_id = e.id)
  from events e
  where e.route_pack and public.is_staff()
  order by e.start_date;
$$;

revoke execute on function public.route_pack_trial() from public, anon;
grant execute on function public.route_pack_trial() to authenticated;
