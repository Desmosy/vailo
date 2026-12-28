-- A company page shows a logo, up to 6 trek photos and a social page link, so people
-- can see the company is real. Photos are uploads to Synoh's own `covers` bucket.

alter table public.companies
  add column logo_url text,
  add column photos text[] not null default '{}',
  add column social_url text;

grant select (logo_url, photos, social_url) on public.companies to anon, authenticated;

/** Managers set the logo, photos and social page. Only Synoh uploads and https links are taken. */
create function public.set_company_media(p_company uuid, p_logo text, p_photos text[], p_social text) returns void
language plpgsql security definer set search_path = public as $$
declare
  upload constant text := '^https?://[^/]+/storage/v1/object/public/covers/[^?#]+$';
  p text;
  social text := nullif(btrim(coalesce(p_social, '')), '');
begin
  perform require_manager(p_company);
  if p_logo is not null and p_logo !~ upload then raise exception 'Upload the logo here.'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 6 then raise exception 'Up to 6 photos.'; end if;
  foreach p in array coalesce(p_photos, '{}') loop
    if p !~ upload then raise exception 'Upload the photos here.'; end if;
  end loop;
  if social is not null and (social !~ '^https://' or char_length(social) > 200) then
    raise exception 'Start the social page link with https://';
  end if;
  update companies set logo_url = p_logo, photos = coalesce(p_photos, '{}'), social_url = social where id = p_company;
end $$;

revoke execute on function public.set_company_media(uuid, text, text[], text) from public, anon;
grant execute on function public.set_company_media(uuid, text, text[], text) to authenticated;
