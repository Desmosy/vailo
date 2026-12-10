-- Feature pack, slice 7: the Guide directory.
--
-- A public, opt-in list of Guides. A Guide is listed only when all of these hold:
-- they chose to be listed, their licence record is linked to an account, Staff
-- have checked the licence, and they are not suspended. Each entry shows the
-- regions and languages they give, their completed Events, and their public
-- Reviews. A Host sends a Guide Offer from it with the existing invite_guide();
-- a Guide with an account never needs the phone number on file.

alter table public.guides
  add column listed boolean not null default false,
  add column regions text[] not null default '{}'
    check (regions <@ array['everest', 'annapurna', 'langtang', 'manaslu', 'mustang', 'kathmandu', 'other']),
  add column languages text[] not null default '{}' check (cardinality(languages) <= 8),
  add column about text not null default '' check (char_length(about) <= 500);

-- The Guide edits their own listing. Turning it on needs an account and a checked licence.
create function public.set_guide_listing(p_listed boolean, p_regions text[], p_languages text[], p_about text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  g guides%rowtype;
  langs text[];
begin
  select * into g from guides where profile_id = auth.uid();
  if not found then raise exception 'Add your guide licence first.'; end if;
  if p_listed and g.licence_status <> 'verified' then
    raise exception 'You can be listed once our team has checked your licence.';
  end if;
  if p_listed and g.suspended_at is not null then raise exception 'Your guide badge is suspended.'; end if;
  select coalesce(array_agg(distinct btrim(l)) filter (where btrim(l) <> ''), '{}') into langs from unnest(coalesce(p_languages, '{}')) l;
  if exists (select 1 from unnest(langs) l where char_length(l) > 30) then raise exception 'Keep each language short.'; end if;

  update guides set
    listed = coalesce(p_listed, false),
    regions = coalesce(p_regions, '{}'),
    languages = langs,
    about = left(btrim(coalesce(p_about, '')), 500)
  where id = g.id;
end $$;

revoke execute on function public.set_guide_listing(boolean, text[], text[], text) from anon, public;
grant execute on function public.set_guide_listing(boolean, text[], text[], text) to authenticated;

-- The directory itself, readable by anyone, signed in or not.
create function public.guide_directory()
returns table (
  id uuid, name text, licence_number text, gender text, profile_id uuid, avatar_url text, regions text[], languages text[], about text,
  completed int, reviews int, would_again int
)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.licence_number, g.gender, g.profile_id, p.avatar_url, g.regions, g.languages, g.about,
    (select count(*)::int from guide_assignments a where a.guide_id = g.id and a.attendance = 'completed'),
    (select count(*)::int from reviews r where r.subject_guide = g.id and review_is_public(r.id)),
    (select count(*)::int from reviews r where r.subject_guide = g.id and r.would_again and review_is_public(r.id))
  from guides g
  join profiles p on p.id = g.profile_id
  where g.listed and g.licence_status = 'verified' and g.suspended_at is null
  order by 10 desc, g.name;
$$;

grant execute on function public.guide_directory() to anon, authenticated;
