-- Staff dashboard: Overview, People and Treks.
--
-- Two new facts about people, each in its own table with no policies, so no
-- client can read or write them directly (a column on profiles could be edited
-- by its owner through "edit own profile"):
--   last_seen      when a person last used the app signed in (touch_last_seen)
--   test_accounts  accounts the team made for trying the app
-- Every count and list leaves out Test accounts and Staff unless asked.
-- Days are Nepal days (Asia/Kathmandu).

-- ---------------------------------------------------------------------------
-- last seen
-- ---------------------------------------------------------------------------
create table public.last_seen (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index last_seen_seen_at_idx on public.last_seen (seen_at);
alter table public.last_seen enable row level security;

-- Called by the app when it opens or comes back to the front. Writes at most
-- once every 15 minutes per person.
create function public.touch_last_seen() returns void
language sql security definer set search_path = public as $$
  insert into last_seen (user_id, seen_at)
  select auth.uid(), now()
  where auth.uid() is not null and exists (select 1 from profiles where id = auth.uid())
  on conflict (user_id) do update set seen_at = excluded.seen_at
  where last_seen.seen_at < now() - interval '15 minutes';
$$;

-- ---------------------------------------------------------------------------
-- test accounts
-- ---------------------------------------------------------------------------
create table public.test_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  marked_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.test_accounts enable row level security;

insert into public.test_accounts (user_id)
select u.id from auth.users u join public.profiles p on p.id = u.id
where u.email like '%@seed.synoh.app' or u.email like '%@sathi.test'
   or u.email like '%@vailo.test' or u.email like '%@example.com'
on conflict do nothing;

-- Whether a person is counted on the dashboard.
create function public.staff_counts(p_user uuid, p_include_test boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select p_include_test or not (
    exists (select 1 from test_accounts where user_id = p_user)
    or coalesce((select is_staff from profiles where id = p_user), false)
  );
$$;

create function public.staff_mark_test(p_user uuid, p_test boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  if p_test then
    insert into test_accounts (user_id, marked_by) values (p_user, auth.uid()) on conflict do nothing;
  else
    delete from test_accounts where user_id = p_user;
  end if;
  perform log_staff(case when p_test then 'marked_test' else 'unmarked_test' end, 'user', p_user::text, p_note);
end $$;

-- ---------------------------------------------------------------------------
-- overview
-- ---------------------------------------------------------------------------
-- Everything the Overview tab shows, in one call. "Since launch" starts on
-- 2026-12-14, the day synoh.app opened to everyone.
create function public.staff_overview(p_include_test boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Kathmandu')::date;
  week_ago timestamptz := now() - interval '7 days';
  launch constant date := date '2026-12-14';
  result jsonb;
begin
  perform require_staff();

  with
  people as (
    select p.*, pp.is_local, ls.seen_at
    from profiles p
    left join profile_private pp on pp.id = p.id
    left join last_seen ls on ls.user_id = p.id
    where staff_counts(p.id, p_include_test)
  ),
  evs as (
    select e.*,
      case
        when e.status = 'cancelled' then 'cancelled'
        when e.start_date > today then 'upcoming'
        when e.end_date < today then 'finished'
        else 'now'
      end as phase,
      exists (select 1 from guide_assignments g where g.event_id = e.id) as has_guide,
      (select count(*) from memberships m
        where m.event_id = e.id and m.status in ('going', 'needs_reconfirm', 'completed', 'no_show')) as members
    from events e
    where staff_counts(e.host_id, p_include_test)
  ),
  reqs as (
    select r.* from join_requests r where staff_counts(r.user_id, p_include_test)
  ),
  days as (
    select d::date as day from generate_series(greatest(launch, today - 89), today, interval '1 day') d
  ),
  funnel_people as (
    select p.id, p.created_at,
      p.name <> '' as profiled,
      exists (select 1 from join_requests r where r.user_id = p.id)
        or exists (select 1 from events e where e.host_id = p.id) as acted,
      exists (select 1 from memberships m where m.user_id = p.id
        and m.status in ('going', 'needs_reconfirm', 'completed', 'no_show')
        and not exists (select 1 from events e where e.id = m.event_id and e.host_id = p.id))
        or exists (select 1 from events e where e.host_id = p.id
          and exists (select 1 from memberships m2 where m2.event_id = e.id and m2.user_id <> p.id
            and m2.status in ('going', 'needs_reconfirm', 'completed', 'no_show'))) as member,
      exists (select 1 from memberships m where m.user_id = p.id
        and (m.attendance = 'completed' or m.status = 'completed')) as finished
    from people p
  )
  select jsonb_build_object(
    'today', today,
    'growth', (select jsonb_build_object(
      'people', count(*),
      'people_week', count(*) filter (where created_at >= week_ago),
      'signups_today', count(*) filter (where (created_at at time zone 'Asia/Kathmandu')::date = today),
      'active_7', count(*) filter (where seen_at >= now() - interval '7 days'),
      'active_30', count(*) filter (where seen_at >= now() - interval '30 days'),
      'locals', count(*) filter (where is_local),
      'visitors', count(*) filter (where is_local is false),
      'unknown_origin', count(*) filter (where is_local is null),
      'verified', count(*) filter (where id_verified_at is not null),
      'guides', (select count(*) from guides g where g.licence_status = 'verified' and g.suspended_at is null
        and (g.profile_id is null or staff_counts(g.profile_id, p_include_test))),
      'guides_waiting', (select count(*) from guides g where g.licence_status = 'pending')
    ) from people),
    'treks', (select jsonb_build_object(
      'posted', count(*),
      'posted_week', count(*) filter (where created_at >= week_ago),
      'upcoming', count(*) filter (where phase = 'upcoming'),
      'now', count(*) filter (where phase = 'now'),
      'finished', count(*) filter (where phase = 'finished'),
      'cancelled', count(*) filter (where phase = 'cancelled'),
      'with_guide', count(*) filter (where has_guide and phase <> 'cancelled'),
      'without_guide', count(*) filter (where not has_guide and phase <> 'cancelled'),
      -- Group size counts the Host and the Guide; members already include the Host.
      'avg_fill', round(avg(least(1.0, (members + case when has_guide then 1 else 0 end)::numeric / capacity))
        filter (where phase <> 'cancelled' and capacity > 0), 3)
    ) from evs),
    'joining', (select jsonb_build_object(
      'sent', count(*),
      'sent_week', count(*) filter (where created_at >= week_ago),
      'approved', count(*) filter (where status = 'approved'),
      'declined', count(*) filter (where status = 'declined'),
      'waiting', count(*) filter (where status = 'pending'),
      'waitlisted', count(*) filter (where status = 'waitlisted'),
      'expired', count(*) filter (where status = 'expired'),
      'withdrawn', count(*) filter (where status = 'withdrawn'),
      'invites', (select count(*) from member_invites i where staff_counts(i.user_id, p_include_test)),
      'invites_week', (select count(*) from member_invites i where staff_counts(i.user_id, p_include_test) and i.created_at >= week_ago)
    ) from reqs),
    'social', jsonb_build_object(
      'posts', (select count(*) from posts x where x.removed_at is null and staff_counts(x.user_id, p_include_test)),
      'posts_week', (select count(*) from posts x where x.removed_at is null and x.created_at >= week_ago and staff_counts(x.user_id, p_include_test)),
      'comments', (select count(*) from post_comments x where x.removed_at is null and staff_counts(x.user_id, p_include_test)),
      'comments_week', (select count(*) from post_comments x where x.removed_at is null and x.created_at >= week_ago and staff_counts(x.user_id, p_include_test)),
      'likes', (select count(*) from post_likes x where staff_counts(x.user_id, p_include_test)),
      'likes_week', (select count(*) from post_likes x where x.created_at >= week_ago and staff_counts(x.user_id, p_include_test)),
      'follows', (select count(*) from follows x where staff_counts(x.follower_id, p_include_test)),
      'follows_week', (select count(*) from follows x where x.created_at >= week_ago and staff_counts(x.follower_id, p_include_test)),
      'direct_messages', (select count(*) from direct_messages x where staff_counts(x.sender_id, p_include_test)),
      'direct_messages_week', (select count(*) from direct_messages x where x.created_at >= week_ago and staff_counts(x.sender_id, p_include_test)),
      'group_messages', (select count(*) from messages x where staff_counts(x.user_id, p_include_test)),
      'group_messages_week', (select count(*) from messages x where x.created_at >= week_ago and staff_counts(x.user_id, p_include_test))
    ),
    'trust', jsonb_build_object(
      'open_reports', (select count(*) from reports where status = 'open'),
      'reports_week', (select count(*) from reports where created_at >= week_ago),
      'strikes', (select count(*) from strikes where voided_at is null),
      'strikes_week', (select count(*) from strikes where voided_at is null and created_at >= week_ago),
      'bans', (select count(*) from sanctions where kind = 'ban' and lifted_at is null and (ends_at is null or ends_at > now())),
      'reviews', (select count(*) from reviews x where staff_counts(x.reviewer_id, p_include_test)),
      'would_again', (select round(avg(case when would_again then 1.0 else 0.0 end), 3) from reviews x
        where staff_counts(x.reviewer_id, p_include_test))
    ),
    'reach', jsonb_build_object(
      'visits', (select count(*) from share_hits where kind = 'visit'),
      'visits_week', (select count(*) from share_hits where kind = 'visit' and created_at >= week_ago),
      'signups', (select count(*) from share_hits where kind = 'signup'),
      'join_requests', (select count(*) from share_hits where kind = 'join_request')
    ),
    'daily', (select jsonb_agg(jsonb_build_object(
      'day', d.day,
      'signups', (select count(*) from people p where (p.created_at at time zone 'Asia/Kathmandu')::date = d.day),
      'treks', (select count(*) from evs e where (e.created_at at time zone 'Asia/Kathmandu')::date = d.day),
      'requests', (select count(*) from reqs r where (r.created_at at time zone 'Asia/Kathmandu')::date = d.day)
    ) order by d.day) from days d),
    'funnel', (select jsonb_build_object(
      'all', jsonb_build_object(
        'signed_up', count(*),
        'profiled', count(*) filter (where profiled),
        'acted', count(*) filter (where acted),
        'member', count(*) filter (where member),
        'finished', count(*) filter (where finished)),
      'week', jsonb_build_object(
        'signed_up', count(*) filter (where created_at >= week_ago),
        'profiled', count(*) filter (where created_at >= week_ago and profiled),
        'acted', count(*) filter (where created_at >= week_ago and acted),
        'member', count(*) filter (where created_at >= week_ago and member),
        'finished', count(*) filter (where created_at >= week_ago and finished))
    ) from funnel_people)
  ) into result;

  return result;
end $$;

-- ---------------------------------------------------------------------------
-- people
-- ---------------------------------------------------------------------------
create function public.staff_people(
  p_search text default '',
  p_origin text default null,      -- 'local' | 'visitor'
  p_verified boolean default null,
  p_guide boolean default null,
  p_active boolean default null,   -- seen in the last 7 days
  p_strikes boolean default null,
  p_include_test boolean default false,
  p_limit int default 50,
  p_offset int default 0
) returns table (
  id uuid,
  name text,
  email text,
  country text,
  avatar_url text,
  is_local boolean,
  verified boolean,
  is_guide boolean,
  is_staff boolean,
  is_test boolean,
  created_at timestamptz,
  last_seen timestamptz,
  hosted bigint,
  joined bigint,
  strikes bigint,
  total bigint
)
language plpgsql stable security definer set search_path = public as $$
declare
  q text := nullif(btrim(regexp_replace(coalesce(p_search, ''), '[%_\\]', '', 'g')), '');
begin
  perform require_staff();
  return query
  with base as (
    select p.id, p.name, u.email::text as email, p.country, p.avatar_url, pp.is_local,
      p.id_verified_at is not null as verified,
      exists (select 1 from guides g where g.profile_id = p.id and g.licence_status = 'verified') as is_guide,
      p.is_staff,
      exists (select 1 from test_accounts t where t.user_id = p.id) as is_test,
      p.created_at, ls.seen_at as last_seen,
      (select count(*) from events e where e.host_id = p.id) as hosted,
      (select count(*) from memberships m join events e on e.id = m.event_id
        where m.user_id = p.id and e.host_id <> p.id
          and m.status in ('going', 'needs_reconfirm', 'completed', 'no_show')) as joined,
      (select count(*) from strikes s where s.user_id = p.id and s.voided_at is null) as strikes
    from profiles p
    join auth.users u on u.id = p.id
    left join profile_private pp on pp.id = p.id
    left join last_seen ls on ls.user_id = p.id
    where staff_counts(p.id, p_include_test)
      and (q is null or p.name ilike '%' || q || '%' or u.email ilike '%' || q || '%')
  )
  select b.*, count(*) over () as total
  from base b
  where (p_origin is null or (p_origin = 'local' and b.is_local) or (p_origin = 'visitor' and b.is_local is false))
    and (p_verified is null or b.verified = p_verified)
    and (p_guide is null or b.is_guide = p_guide)
    and (p_active is null or (b.last_seen >= now() - interval '7 days') = p_active)
    and (p_strikes is null or (b.strikes > 0) = p_strikes)
  order by b.created_at desc, b.id
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

-- One log entry per settled search, written by the app.
create function public.staff_log_people_search(p_search text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  if btrim(coalesce(p_search, '')) = '' then return; end if;
  perform log_staff('people_searched', 'search', left(btrim(p_search), 60), btrim(p_search));
end $$;

-- ---------------------------------------------------------------------------
-- treks
-- ---------------------------------------------------------------------------
create function public.staff_treks(
  p_phase text default null,       -- 'upcoming' | 'now' | 'finished' | 'cancelled'
  p_include_test boolean default false,
  p_limit int default 50,
  p_offset int default 0
) returns table (
  id text,
  title text,
  region text,
  start_date date,
  end_date date,
  phase text,
  capacity int,
  members bigint,
  has_guide boolean,
  waiting bigint,
  host_id uuid,
  host_name text,
  created_at timestamptz,
  total bigint
)
language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Kathmandu')::date;
begin
  perform require_staff();
  return query
  with base as (
    select e.id, e.title, e.region, e.start_date, e.end_date,
      case
        when e.status = 'cancelled' then 'cancelled'
        when e.start_date > today then 'upcoming'
        when e.end_date < today then 'finished'
        else 'now'
      end as phase,
      e.capacity,
      (select count(*) from memberships m where m.event_id = e.id
        and m.status in ('going', 'needs_reconfirm', 'completed', 'no_show')) as members,
      exists (select 1 from guide_assignments g where g.event_id = e.id) as has_guide,
      (select count(*) from join_requests r where r.event_id = e.id and r.status = 'pending') as waiting,
      e.host_id, p.name as host_name, e.created_at
    from events e
    join profiles p on p.id = e.host_id
    where staff_counts(e.host_id, p_include_test)
  )
  select b.*, count(*) over () as total
  from base b
  where p_phase is null or b.phase = p_phase
  order by b.created_at desc, b.id
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------
revoke all on table public.last_seen, public.test_accounts from anon, authenticated;

revoke execute on function public.touch_last_seen() from anon, public;
revoke execute on function public.staff_counts(uuid, boolean) from anon, authenticated, public;
revoke execute on function public.staff_mark_test(uuid, boolean, text) from anon, public;
revoke execute on function public.staff_overview(boolean) from anon, public;
revoke execute on function public.staff_people(text, text, boolean, boolean, boolean, boolean, boolean, int, int) from anon, public;
revoke execute on function public.staff_log_people_search(text) from anon, public;
revoke execute on function public.staff_treks(text, boolean, int, int) from anon, public;

grant execute on function public.touch_last_seen() to authenticated;
grant execute on function public.staff_mark_test(uuid, boolean, text) to authenticated;
grant execute on function public.staff_overview(boolean) to authenticated;
grant execute on function public.staff_people(text, text, boolean, boolean, boolean, boolean, boolean, int, int) to authenticated;
grant execute on function public.staff_log_people_search(text) to authenticated;
grant execute on function public.staff_treks(text, boolean, int, int) to authenticated;
