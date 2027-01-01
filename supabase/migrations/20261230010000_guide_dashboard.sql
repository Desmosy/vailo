-- The Guide dashboard: a portfolio, free dates, treks that fit, a daily summary
-- of new ones, and a directory filter for Hosts (docs/UI_FIXES_LOG.md, item 6).
--
--   guides.routes, max_altitude_m, years_guiding, certificates, day_rate_usd
--                           the portfolio. Certificates are self-declared: Staff
--                           check only the licence. The daily fee is guidance;
--                           an offer is still one fee for the whole trek.
--   guide_free_dates        date ranges a Guide is free. Only the Guide and Staff
--                           see them. Hosts only learn whether a Guide is free on
--                           their trek's dates.
--   guide_is_free(g, s, e)  the Guide set a free range covering s..e and is not
--                           already guiding a trek on those days.
--   guide_matches_for(g)    open treks asking for a guide that fit the Guide: in
--                           their free dates (any dates when they set none), a
--                           region they guide (any when they set none), not above
--                           their highest altitude, woman-guide treks only to
--                           women. Routes they know come first, then nearest.
--   guide_matches()         the same for the signed-in Guide.
--   send_guide_match_digest at most one notice a day per Guide, about treks they
--                           were not told about before. In-app only.
--   guide_directory(s, e)   with dates, only Guides free on them.

alter table public.guides
  add column routes text[] not null default '{}',
  add column max_altitude_m integer check (max_altitude_m between 1000 and 8849),
  add column years_guiding integer check (years_guiding between 0 and 60),
  add column certificates text[] not null default '{}',
  add column day_rate_usd integer check (day_rate_usd between 1 and 1000);

create table public.guide_free_dates (
  id bigint generated always as identity primary key,
  guide_id uuid not null references public.guides (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (end_date - start_date <= 366)
);
create index guide_free_dates_guide on public.guide_free_dates (guide_id, start_date);
alter table public.guide_free_dates enable row level security;
revoke all on public.guide_free_dates from anon, authenticated;
grant select on public.guide_free_dates to authenticated;
create policy "a guide sees their own free dates" on public.guide_free_dates for select
  using (guide_id = my_guide_id() or is_staff());

-- Treks a Guide was already told about, so the daily notice only has new ones.
create table public.guide_match_notices (
  guide_id uuid not null references public.guides (id) on delete cascade,
  event_id text not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (guide_id, event_id)
);
alter table public.guide_match_notices enable row level security;
revoke all on public.guide_match_notices from anon, authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent', 'guide_changed', 'removed', 'cancelled',
  'member_left', 'place_free', 'request_new', 'request_approved', 'request_declined', 'attendance_due', 'review_due',
  'review_received', 'strike', 'sanction', 'appeal_decided', 'sanction_lifted', 'medical_released', 'id_reviewed',
  'invited', 'followed_hosts', 'company', 'guide_matches']));

-- The Guide's portfolio.
create function public.set_guide_portfolio(p_routes text[], p_max_altitude int, p_years int, p_certificates text[], p_day_rate int)
returns void
language plpgsql security definer set search_path = public as $$
declare
  g uuid := my_guide_id();
  certs text[];
begin
  if g is null then raise exception 'Add your guide licence first.'; end if;
  if p_max_altitude is not null and p_max_altitude not between 1000 and 8849 then
    raise exception 'Give your highest altitude in metres, between 1000 and 8849.';
  end if;
  if p_years is not null and p_years not between 0 and 60 then raise exception 'Years guiding should be between 0 and 60.'; end if;
  if p_day_rate is not null and p_day_rate not between 1 and 1000 then raise exception 'Give your daily fee in US dollars, up to 1000.'; end if;
  select coalesce(array_agg(distinct left(btrim(c), 60)) filter (where btrim(c) <> ''), '{}') into certs
  from unnest(coalesce(p_certificates, '{}')) c;
  if cardinality(certs) > 10 then raise exception 'List up to 10 certificates.'; end if;
  if cardinality(coalesce(p_routes, '{}')) > 30 then raise exception 'Pick up to 30 routes.'; end if;
  update guides set
    routes = coalesce((select array_agg(distinct r) from unnest(p_routes) r where char_length(r) between 1 and 40), '{}'),
    max_altitude_m = p_max_altitude,
    years_guiding = p_years,
    certificates = certs,
    day_rate_usd = p_day_rate
  where id = g;
end $$;

-- Free dates: added and removed by the Guide only.
create function public.add_guide_free_dates(p_start date, p_end date) returns bigint
language plpgsql security definer set search_path = public set timezone to 'Asia/Kathmandu' as $$
declare
  g uuid := my_guide_id();
  new_id bigint;
begin
  if g is null then raise exception 'Add your guide licence first.'; end if;
  if p_start is null or p_end is null or p_end < p_start then raise exception 'Pick the first and last day you are free.'; end if;
  if p_end < current_date then raise exception 'Those dates are in the past.'; end if;
  if p_end - p_start > 366 then raise exception 'Add up to a year at a time.'; end if;
  if (select count(*) from guide_free_dates where guide_id = g and end_date >= current_date) >= 30 then
    raise exception 'You have 30 free date ranges. Remove some first.';
  end if;
  insert into guide_free_dates (guide_id, start_date, end_date) values (g, greatest(p_start, current_date), p_end)
  returning id into new_id;
  return new_id;
end $$;

create function public.remove_guide_free_dates(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from guide_free_dates where id = p_id and guide_id = my_guide_id();
end $$;

create function public.guide_is_free(p_guide uuid, p_start date, p_end date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guide_free_dates f where f.guide_id = p_guide and f.start_date <= p_start and f.end_date >= p_end)
     and not exists (select 1 from guide_assignments a join events e on e.id = a.event_id
                     where a.guide_id = p_guide and e.status = 'open'
                       and e.start_date <= p_end and e.end_date >= p_start);
$$;

-- Open treks asking for a guide that fit this Guide. The caller decides who may ask.
create function public.guide_matches_for(p_guide uuid)
returns table (event_id text, known_route boolean, start_date date)
language sql stable security definer set search_path = public set timezone to 'Asia/Kathmandu' as $$
  with g as (
    select gd.*, exists (select 1 from guide_free_dates f where f.guide_id = gd.id and f.end_date >= current_date) as has_dates
    from guides gd where gd.id = p_guide and gd.licence_status <> 'rejected' and gd.suspended_at is null
  )
  select e.id, coalesce(e.route_key = any (g.routes), false), e.start_date
  from events e, g
  where e.status = 'open' and e.guide_slot = 'open' and e.start_date > current_date
    and e.host_id is distinct from g.profile_id
    -- Test Events only reach Test accounts.
    and (not is_test_account(e.host_id) or (g.profile_id is not null and is_test_account(g.profile_id)))
    and (cardinality(g.regions) = 0 or e.region = any (g.regions))
    and (e.max_altitude_m is null or g.max_altitude_m is null or e.max_altitude_m <= g.max_altitude_m)
    and (not e.female_guide_only or g.gender = 'woman')
    and not exists (select 1 from memberships m where m.event_id = e.id and m.user_id = g.profile_id)
    and (case when g.has_dates then guide_is_free(g.id, e.start_date, e.end_date)
              else not exists (select 1 from guide_assignments a join events x on x.id = a.event_id
                               where a.guide_id = g.id and x.status = 'open'
                                 and x.start_date <= e.end_date and x.end_date >= e.start_date) end)
  order by 2 desc, e.start_date, e.id
  limit 100;
$$;

create function public.guide_matches()
returns table (event_id text, known_route boolean, start_date date)
language sql stable security definer set search_path = public as $$
  select * from guide_matches_for(my_guide_id());
$$;

-- Once a day: tell each Guide about treks that fit them and are new to them.
create function public.send_guide_match_digest() returns integer
language plpgsql security definer set search_path = public set timezone to 'Asia/Kathmandu' as $$
declare
  g record;
  fresh text[];
  sent int := 0;
begin
  for g in
    select id, profile_id from guides
    where profile_id is not null and licence_status <> 'rejected' and suspended_at is null
  loop
    select coalesce(array_agg(m.event_id), '{}') into fresh
    from guide_matches_for(g.id) m
    where not exists (select 1 from guide_match_notices n where n.guide_id = g.id and n.event_id = m.event_id);
    if cardinality(fresh) = 0 then continue; end if;
    insert into guide_match_notices (guide_id, event_id) select g.id, unnest(fresh) on conflict do nothing;
    perform notify(g.profile_id, 'guide_matches', null,
      case when cardinality(fresh) = 1 then '1 new trek looking for a guide fits you'
           else cardinality(fresh) || ' new treks looking for a guide fit you' end,
      'Open your Guide dashboard to offer to guide.');
    sent := sent + 1;
  end loop;
  return sent;
end $$;

-- 08:00 in Nepal (02:15 UTC).
select cron.schedule('synoh-guide-matches', '15 2 * * *', 'select public.send_guide_match_digest()');

-- The directory, with the portfolio, and with dates only Guides free on them.
drop function public.guide_directory();
create function public.guide_directory(p_start date default null, p_end date default null)
returns table (id uuid, name text, licence_number text, gender text, profile_id uuid, avatar_url text, regions text[],
  languages text[], about text, completed integer, reviews integer, would_again integer,
  routes text[], max_altitude_m integer, years_guiding integer, certificates text[], day_rate_usd integer)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.licence_number, g.gender, g.profile_id, p.avatar_url, g.regions, g.languages, g.about,
    (select count(*)::int from guide_assignments a where a.guide_id = g.id and a.attendance = 'completed'),
    (select count(*)::int from reviews r where r.subject_guide = g.id and review_is_public(r.id)),
    (select count(*)::int from reviews r where r.subject_guide = g.id and r.would_again and review_is_public(r.id)),
    g.routes, g.max_altitude_m, g.years_guiding, g.certificates, g.day_rate_usd
  from guides g
  join profiles p on p.id = g.profile_id
  where g.listed and g.licence_status = 'verified' and g.suspended_at is null
    and (p_start is null or p_end is null or guide_is_free(g.id, p_start, p_end))
  order by 10 desc, g.name;
$$;

revoke execute on function public.guide_matches_for(uuid), public.send_guide_match_digest(), public.guide_is_free(uuid, date, date)
  from public, anon, authenticated;
revoke execute on function public.set_guide_portfolio(text[], int, int, text[], int), public.add_guide_free_dates(date, date),
  public.remove_guide_free_dates(bigint), public.guide_matches() from public, anon;
grant execute on function public.set_guide_portfolio(text[], int, int, text[], int), public.add_guide_free_dates(date, date),
  public.remove_guide_free_dates(bigint), public.guide_matches() to authenticated;
grant execute on function public.guide_directory(date, date) to anon, authenticated;
