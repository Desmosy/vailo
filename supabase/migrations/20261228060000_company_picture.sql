-- A company's profile picture: a big photo at the top of the right-hand column of its
-- page (the office, the team, a trek), separate from the small logo beside its name.

alter table public.companies add column picture_url text;
grant select (picture_url) on public.companies to anon, authenticated;

create function public.set_company_picture(p_company uuid, p_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_manager(p_company);
  if p_url is not null and p_url !~ '^https?://[^/]+/storage/v1/object/public/covers/[^?#]+$' then
    raise exception 'Upload the picture here.';
  end if;
  update companies set picture_url = p_url where id = p_company;
end $$;

revoke execute on function public.set_company_picture(uuid, text) from public, anon;
grant execute on function public.set_company_picture(uuid, text) to authenticated;
