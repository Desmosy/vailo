-- After the trek (slice 7): attendance, Strikes and penalties, appeals, reviews.
--
-- Attendance
--   * The host marks each member and the guide as completed or no-show, from
--     the start date until 7 days after the end. After that the guide (with an
--     account) can mark anyone still unmarked, until 30 days after the end.
--   * Nobody marking it leaves attendance unrecorded: no Strikes, and reviews
--     are still allowed.
--   * Attendance lives in its own column. Membership status stays 'going', so
--     the group keeps its chat and the trek stays in "My treks".
--
-- Strikes (reliability)
--   * A no-show, leaving after reconfirming (membership status 'no_show' from
--     slice 6), or a host cancelling within 7 days of the start once people
--     have joined.
--   * Counted over the last 12 months: 1st a warning, 2nd a 30-day block on
--     joining and hosting, 3rd a ban.
--   * A guide's Strikes attach to the guide record. Three suspend the guide:
--     the badge goes and no new Guide Assignments or offers.
--   * Correcting a no-show to completed voids its Strike and lifts what it caused.
--   * Safety and fraud bans are made by Staff (slice 9 adds the screen).
--
-- Enforcement
--   * Blocked: no join requests, no hosting, no guide offers.
--   * Banned: nothing that writes (also posts, comments, likes, messages, reviews).
--   * Checked by triggers on every table people write to, so no function can
--     skip it.
--
-- Appeals: one per decision (sanction), decided by Staff.
--
-- Reviews
--   * Everyone who trekked (not a no-show) reviews the others they trekked
--     with, the guide included, from the end date until 30 days after.
--   * Would trek with again (yes / no), up to 3 tags from a fixed list,
--     optional words. No stars.
--   * Blind: hidden until the other person reviews back, or 14 days after the
--     end date. The writer and Staff always see it.
--   * Profiles show the share of "yes" once there are 3 or more visible reviews.

-- ---------------------------------------------------------------------------
-- notification kinds
-- ---------------------------------------------------------------------------

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent',
  'guide_changed', 'removed', 'cancelled', 'member_left', 'place_free',
  'request_new', 'request_approved', 'request_declined',
  'attendance_due', 'review_due', 'review_received', 'strike', 'sanction', 'appeal_decided'
));

-- ---------------------------------------------------------------------------
-- attendance
-- ---------------------------------------------------------------------------

alter table public.memberships
  add column attendance text check (attendance in ('completed', 'no_show')),
  add column attendance_by uuid references public.profiles (id) on delete set null,
  add column attendance_at timestamptz;

alter table public.guide_assignments
  add column attendance_by uuid references public.profiles (id) on delete set null,
  add column attendance_at timestamptz;

alter table public.guides add column suspended_at timestamptz;

alter table public.events
  -- When the host was asked to mark attendance (the day after the end).
  add column attendance_prompt_at timestamptz,
  -- When the guide was asked, once the host's 7 days ran out.
  add column guide_attendance_prompt_at timestamptz;

-- ---------------------------------------------------------------------------
-- strikes, sanctions, appeals
-- ---------------------------------------------------------------------------

create table public.strikes (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  guide_id uuid references public.guides (id) on delete cascade,
  event_id text references public.events (id) on delete set null,
  reason text not null check (reason in ('no_show', 'late_drop_out', 'late_cancel')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  void_note text check (char_length(void_note) <= 1000),
  check ((user_id is null) <> (guide_id is null))
);

create index strikes_user_idx on public.strikes (user_id, created_at) where voided_at is null;
create index strikes_guide_idx on public.strikes (guide_id, created_at) where voided_at is null;
create unique index strikes_one_per_event on public.strikes
  (coalesce(user_id::text, guide_id::text), event_id, reason) where voided_at is null;

create table public.sanctions (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  guide_id uuid references public.guides (id) on delete cascade,
  kind text not null check (kind in ('warning', 'block', 'ban', 'guide_suspended')),
  cause text not null check (cause in ('reliability', 'safety', 'fraud')),
  strike_id bigint references public.strikes (id) on delete set null,
  note text not null default '' check (char_length(note) <= 1000),
  starts_at timestamptz not null default now(),
  -- Blocks end; warnings, bans and suspensions don't.
  ends_at timestamptz,
  -- Null when the rules made it automatically.
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by uuid references public.profiles (id) on delete set null,
  lift_note text check (char_length(lift_note) <= 1000),
  check ((user_id is null) <> (guide_id is null)),
  check ((kind = 'block') = (ends_at is not null))
);

create index sanctions_user_idx on public.sanctions (user_id) where lifted_at is null;
create index sanctions_guide_idx on public.sanctions (guide_id) where lifted_at is null;

create table public.appeals (
  id bigint generated always as identity primary key,
  -- One appeal per decision.
  sanction_id bigint not null unique references public.sanctions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'upheld', 'overturned')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  created_at timestamptz not null default now()
);

alter table public.strikes enable row level security;
alter table public.sanctions enable row level security;
alter table public.appeals enable row level security;

-- A guide sees the Strikes and sanctions on their own guide record.
create policy "see own strikes" on public.strikes for select
  using (user_id = auth.uid() or guide_id = public.my_guide_id() or public.is_staff());
create policy "see own sanctions" on public.sanctions for select
  using (user_id = auth.uid() or guide_id = public.my_guide_id() or public.is_staff());
create policy "see own appeals" on public.appeals for select
  using (user_id = auth.uid() or public.is_staff());

-- Strikes in the last 12 months that still count.
create function public.strike_count(p_user uuid, p_guide uuid default null) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from strikes
  where voided_at is null and created_at > now() - interval '12 months'
    and ((p_user is not null and user_id = p_user) or (p_guide is not null and guide_id = p_guide));
$$;

-- What each Strike leads to.
create function public.strike_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  why text;
  ev text;
  gprofile uuid;
begin
  why := case new.reason
    when 'no_show' then 'You were marked as a no-show'
    when 'late_drop_out' then 'You left after reconfirming'
    else 'You cancelled within 7 days of the start, after people had joined'
  end;
  select title into ev from events where id = new.event_id;
  why := why || coalesce(' on ' || ev, '') || '.';

  if new.user_id is not null then
    n := strike_count(new.user_id);
    if n <= 1 then
      insert into sanctions (user_id, kind, cause, strike_id) values (new.user_id, 'warning', 'reliability', new.id);
      perform notify(new.user_id, 'strike', new.event_id, 'A warning on your account',
        why || ' This is your first strike. A second one within a year blocks joining and hosting for 30 days. You can appeal from your profile.');
    elsif n = 2 then
      insert into sanctions (user_id, kind, cause, strike_id, ends_at)
      values (new.user_id, 'block', 'reliability', new.id, now() + interval '30 days');
      perform notify(new.user_id, 'sanction', new.event_id, 'You can''t join or host treks for 30 days',
        why || ' This is your second strike within a year. A third one is a ban. You can appeal from your profile.');
    else
      insert into sanctions (user_id, kind, cause, strike_id) values (new.user_id, 'ban', 'reliability', new.id);
      perform notify(new.user_id, 'sanction', new.event_id, 'Your account is banned',
        why || ' This is your third strike within a year. You can appeal once from your profile.');
    end if;
  else
    n := strike_count(null, new.guide_id);
    select profile_id into gprofile from guides where id = new.guide_id;
    if n >= 3 then
      update guides set suspended_at = coalesce(suspended_at, now()) where id = new.guide_id;
      insert into sanctions (guide_id, kind, cause, strike_id) values (new.guide_id, 'guide_suspended', 'reliability', new.id);
      perform notify(gprofile, 'sanction', new.event_id, 'Your guide badge is suspended',
        'You have 3 strikes as a guide within a year, so you can''t take new treks. You can appeal from your profile.');
    else
      insert into sanctions (guide_id, kind, cause, strike_id) values (new.guide_id, 'warning', 'reliability', new.id);
      perform notify(gprofile, 'strike', new.event_id, 'A strike on your guide record',
        'You were marked as a no-show' || coalesce(' on ' || ev, '') || '. Three strikes within a year suspend your guide badge.');
    end if;
  end if;
  return null;
end $$;

create trigger strikes_added after insert on public.strikes
  for each row execute function public.strike_added();

-- Void a Strike and lift whatever it caused.
create function public.void_strike(p_strike bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s strikes%rowtype;
begin
  update strikes set voided_at = now(), voided_by = auth.uid(), void_note = left(p_note, 1000)
  where id = p_strike and voided_at is null
  returning * into s;
  if not found then return; end if;
  update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = left(p_note, 1000)
  where strike_id = p_strike and lifted_at is null;
  if s.guide_id is not null and strike_count(null, s.guide_id) < 3 then
    update guides set suspended_at = null where id = s.guide_id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- standing: blocks and bans
-- ---------------------------------------------------------------------------

-- 'banned', 'blocked' or 'ok'.
create function public.standing(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from sanctions where user_id = p_user and kind = 'ban' and lifted_at is null) then 'banned'
    when exists (select 1 from sanctions where user_id = p_user and kind = 'block' and lifted_at is null and ends_at > now()) then 'blocked'
    else 'ok'
  end;
$$;

-- p_action: 'join', 'host' or 'guide' are refused while blocked; everything
-- is refused while banned. Nothing is checked without a signed-in user.
create function public.check_standing(p_action text) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  st text;
  until timestamptz;
begin
  if auth.uid() is null then return; end if;
  st := standing(auth.uid());
  if st = 'banned' then
    raise exception 'Your account is banned. You can appeal from your profile.';
  end if;
  if st = 'blocked' and p_action in ('join', 'host', 'guide') then
    select max(ends_at) into until from sanctions
    where user_id = auth.uid() and kind = 'block' and lifted_at is null and ends_at > now();
    raise exception 'Your account can''t join or host treks until %. You can appeal from your profile.', to_char(until, 'FMDD Mon YYYY');
  end if;
end $$;

create function public.enforce_standing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform check_standing(tg_argv[0]);
  return new;
end $$;

create trigger join_requests_standing before insert on public.join_requests
  for each row execute function public.enforce_standing('join');
create trigger events_standing before insert on public.events
  for each row execute function public.enforce_standing('host');
create trigger guide_offers_standing before insert on public.guide_offers
  for each row execute function public.enforce_standing('guide');
create trigger posts_standing before insert on public.posts
  for each row execute function public.enforce_standing('post');
create trigger post_comments_standing before insert on public.post_comments
  for each row execute function public.enforce_standing('post');
create trigger post_likes_standing before insert on public.post_likes
  for each row execute function public.enforce_standing('post');
create trigger messages_standing before insert on public.messages
  for each row execute function public.enforce_standing('post');
create trigger direct_messages_standing before insert on public.direct_messages
  for each row execute function public.enforce_standing('post');

-- A suspended guide takes no new treks.
create function public.check_guide_active() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from guides where id = new.guide_id and suspended_at is not null) then
    raise exception 'This guide can''t take new treks right now.';
  end if;
  return new;
end $$;

create trigger guide_assignments_active before insert on public.guide_assignments
  for each row execute function public.check_guide_active();
create trigger guide_offers_active before insert on public.guide_offers
  for each row execute function public.check_guide_active();

-- ---------------------------------------------------------------------------
-- strikes from slice 6: leaving after reconfirming, late host cancellation
-- ---------------------------------------------------------------------------

create function public.membership_strike() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'no_show' and old.status = 'going' then
    insert into strikes (user_id, event_id, reason, created_by)
    values (new.user_id, new.event_id, 'late_drop_out', auth.uid())
    on conflict do nothing;
  end if;
  return null;
end $$;

create trigger memberships_strike after update of status on public.memberships
  for each row execute function public.membership_strike();

create function public.cancel_strike() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status = 'open' and auth.uid() is not null
     and new.start_date - current_date <= 7 and has_joiners(new.id) then
    insert into strikes (user_id, event_id, reason, created_by)
    values (new.host_id, new.id, 'late_cancel', auth.uid())
    on conflict do nothing;
  end if;
  return null;
end $$;

create trigger events_cancel_strike after update of status on public.events
  for each row execute function public.cancel_strike();

-- ---------------------------------------------------------------------------
-- marking attendance
-- ---------------------------------------------------------------------------

-- 'host', 'guide' or null: who may mark attendance on this trek today.
create function public.attendance_marker(p_event text) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  select * into e from events where id = p_event;
  if not found or e.status <> 'open' or current_date < e.start_date then return null; end if;
  if e.host_id = auth.uid() and current_date <= e.end_date + 7 then return 'host'; end if;
  if current_date > e.end_date + 7 and current_date <= e.end_date + 30 and exists (
    select 1 from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and g.profile_id = auth.uid() and g.licence_status = 'verified'
  ) then
    return 'guide';
  end if;
  return null;
end $$;

create function public.mark_attendance(p_event text, p_user uuid, p_attendance text) returns void
language plpgsql security definer set search_path = public as $$
declare
  marker text;
  m memberships%rowtype;
  st bigint;
begin
  if p_attendance not in ('completed', 'no_show') then raise exception 'Unknown attendance'; end if;
  marker := attendance_marker(p_event);
  if marker is null then
    raise exception 'Attendance can be marked by the host from the start until 7 days after the end, then by the guide.';
  end if;
  if p_user = auth.uid() then raise exception 'You can''t mark your own attendance.'; end if;

  select * into m from memberships where event_id = p_event and user_id = p_user and status = 'going' for update;
  if not found then raise exception 'This person is not in the group'; end if;
  -- After the host's 7 days, the guide only fills in what is still unmarked.
  if marker = 'guide' and m.attendance is not null then raise exception 'The host already marked this person.'; end if;
  if m.attendance is not distinct from p_attendance then return; end if;

  update memberships set attendance = p_attendance, attendance_by = auth.uid(), attendance_at = now()
  where event_id = p_event and user_id = p_user;

  if p_attendance = 'no_show' then
    insert into strikes (user_id, event_id, reason, created_by) values (p_user, p_event, 'no_show', auth.uid())
    on conflict do nothing;
  else
    select id into st from strikes where user_id = p_user and event_id = p_event and reason = 'no_show' and voided_at is null;
    if found then perform void_strike(st, 'Attendance corrected to completed'); end if;
  end if;
end $$;

create function public.mark_guide_attendance(p_event text, p_attendance text) returns void
language plpgsql security definer set search_path = public as $$
declare
  a guide_assignments%rowtype;
  st bigint;
begin
  if p_attendance not in ('completed', 'no_show') then raise exception 'Unknown attendance'; end if;
  if attendance_marker(p_event) is distinct from 'host' then
    raise exception 'Only the host can mark the guide, from the start until 7 days after the end.';
  end if;
  select * into a from guide_assignments where event_id = p_event for update;
  if not found then raise exception 'This trek has no guide'; end if;
  if host_is_guide(p_event) then raise exception 'You guided this trek yourself.'; end if;
  if a.attendance is not distinct from p_attendance then return; end if;

  update guide_assignments set attendance = p_attendance, attendance_by = auth.uid(), attendance_at = now()
  where event_id = p_event;

  if p_attendance = 'no_show' then
    insert into strikes (guide_id, event_id, reason, created_by) values (a.guide_id, p_event, 'no_show', auth.uid())
    on conflict do nothing;
  else
    select id into st from strikes where guide_id = a.guide_id and event_id = p_event and reason = 'no_show' and voided_at is null;
    if found then perform void_strike(st, 'Attendance corrected to completed'); end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- appeals
-- ---------------------------------------------------------------------------

create function public.file_appeal(p_sanction bigint, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s sanctions%rowtype;
begin
  select * into s from sanctions where id = p_sanction;
  if not found or not (s.user_id = auth.uid() or s.guide_id = my_guide_id()) then
    raise exception 'Decision not found';
  end if;
  if s.lifted_at is not null then raise exception 'This decision was already lifted.'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 10 then
    raise exception 'Tell us a bit more, at least a sentence.';
  end if;
  if exists (select 1 from appeals where sanction_id = p_sanction) then
    raise exception 'You already appealed this decision. Each decision can be appealed once.';
  end if;
  insert into appeals (sanction_id, user_id, body) values (p_sanction, auth.uid(), btrim(p_body));
end $$;

-- ---------------------------------------------------------------------------
-- reviews
-- ---------------------------------------------------------------------------

create function public.review_tags() returns text[]
language sql immutable as $$
  select array[
    'Reliable', 'Good company', 'Good pace', 'Well prepared', 'Helpful', 'Calm when it got hard', 'Knows the route',
    'Often late', 'Unprepared', 'Hard to reach', 'Did not pull their weight'
  ];
$$;

create table public.reviews (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  subject_user uuid references public.profiles (id) on delete cascade,
  subject_guide uuid references public.guides (id) on delete cascade,
  would_again boolean not null,
  tags text[] not null default '{}' check (cardinality(tags) <= 3 and tags <@ public.review_tags()),
  body text not null default '' check (char_length(body) <= 1000),
  created_at timestamptz not null default now(),
  check ((subject_user is null) <> (subject_guide is null)),
  check (subject_user is distinct from reviewer_id)
);

create unique index reviews_one_per_person on public.reviews (event_id, reviewer_id, subject_user) where subject_user is not null;
create unique index reviews_one_per_guide on public.reviews (event_id, reviewer_id, subject_guide) where subject_guide is not null;
create index reviews_subject_user_idx on public.reviews (subject_user);
create index reviews_subject_guide_idx on public.reviews (subject_guide);

alter table public.reviews enable row level security;

-- Trekked on this event: in the group (or its guide) and not a no-show.
create function public.trekked_in(p_user uuid, p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships
    where event_id = p_event and user_id = p_user and status = 'going' and attendance is distinct from 'no_show'
  ) or exists (
    select 1 from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and g.profile_id = p_user and a.attendance is distinct from 'no_show'
  );
$$;

-- Blind until the other side reviews back, or 14 days after the end date.
create function public.review_is_public(p_review bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from reviews r join events e on e.id = r.event_id
    where r.id = p_review and (
      current_date >= e.end_date + 14
      or (r.subject_user is not null and exists (
        select 1 from reviews b where b.event_id = r.event_id and b.reviewer_id = r.subject_user and b.subject_user = r.reviewer_id))
      or (r.subject_guide is not null and exists (
        select 1 from reviews b join guides g on g.id = r.subject_guide
        where b.event_id = r.event_id and b.reviewer_id = g.profile_id and b.subject_user = r.reviewer_id))
    )
  );
$$;

create policy "read visible reviews" on public.reviews for select
  using (reviewer_id = auth.uid() or public.is_staff() or public.review_is_public(id));

create function public.write_review(
  p_event text, p_subject_user uuid, p_subject_guide uuid, p_would_again boolean, p_tags text[], p_body text default ''
) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  subject_profile uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform check_standing('review');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if current_date <= e.end_date then raise exception 'Reviews open the day after the trek ends.'; end if;
  if current_date > e.end_date + 30 then raise exception 'Reviews close 30 days after the trek.'; end if;
  if not trekked_in(auth.uid(), p_event) then raise exception 'Only people who went on this trek can review it.'; end if;
  if (p_subject_user is null) = (p_subject_guide is null) then raise exception 'Review one person at a time.'; end if;

  if p_subject_user is not null then
    if p_subject_user = auth.uid() then raise exception 'You can''t review yourself.'; end if;
    if not exists (select 1 from memberships where event_id = p_event and user_id = p_subject_user
                   and status = 'going' and attendance is distinct from 'no_show') then
      raise exception 'This person was not on the trek with you.';
    end if;
  else
    select g.profile_id into subject_profile from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and a.guide_id = p_subject_guide and a.attendance is distinct from 'no_show';
    if not found then raise exception 'This guide was not on the trek with you.'; end if;
    if subject_profile = auth.uid() then raise exception 'You can''t review yourself.'; end if;
  end if;

  if cardinality(coalesce(p_tags, '{}')) > 3 then raise exception 'Pick up to 3 tags.'; end if;
  if not coalesce(p_tags, '{}') <@ review_tags() then raise exception 'Pick tags from the list.'; end if;

  begin
    insert into reviews (event_id, reviewer_id, subject_user, subject_guide, would_again, tags, body)
    values (p_event, auth.uid(), p_subject_user, p_subject_guide, p_would_again, coalesce(p_tags, '{}'), left(btrim(coalesce(p_body, '')), 1000));
  exception when unique_violation then
    raise exception 'You already reviewed this person for this trek.';
  end;

  perform notify(coalesce(p_subject_user, subject_profile), 'review_received', p_event,
    first_name(auth.uid()) || ' reviewed you for ' || e.title,
    'Write your review of them to see it. Otherwise it shows 14 days after the trek.');
end $$;

-- Public numbers for a profile: treks done, no-shows, and reviews.
create function public.profile_record(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'treks', (select count(*) from memberships m join events e on e.id = m.event_id
              where m.user_id = p_user and m.status = 'going' and e.status = 'open'
                and e.end_date < current_date and m.attendance is distinct from 'no_show'),
    'no_shows', (select count(*) from memberships where user_id = p_user
                 and (attendance = 'no_show' or status = 'no_show')),
    'reviews', (select count(*) from reviews r where r.subject_user = p_user and review_is_public(r.id)),
    'yes', (select count(*) from reviews r where r.subject_user = p_user and r.would_again and review_is_public(r.id))
  );
$$;

create function public.guide_record(p_guide uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'treks', (select count(*) from guide_assignments a join events e on e.id = a.event_id
              where a.guide_id = p_guide and e.status = 'open' and e.end_date < current_date
                and a.attendance is distinct from 'no_show'),
    'no_shows', (select count(*) from guide_assignments where guide_id = p_guide and attendance = 'no_show'),
    'reviews', (select count(*) from reviews r where r.subject_guide = p_guide and review_is_public(r.id)),
    'yes', (select count(*) from reviews r where r.subject_guide = p_guide and r.would_again and review_is_public(r.id))
  );
$$;

-- ---------------------------------------------------------------------------
-- timed work: ask for attendance and reviews once a trek ends
-- ---------------------------------------------------------------------------

create or replace function public.run_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  r record;
begin
  perform expire_stale_requests();

  -- Three days before the start: members and the guide reconfirm.
  for e in
    select * from events
    where status = 'open' and start_prompt_at is null
      and start_date > current_date and start_date <= current_date + 3
    for update
  loop
    update events set start_prompt_at = now() where id = e.id;

    with asked as (
      update memberships
      set reconfirm = 'needed', reconfirm_reason = 'starting_soon', reconfirm_asked_at = now(), reconfirmed_at = null
      where event_id = e.id and status = 'going' and user_id <> e.host_id and reconfirm is distinct from 'needed'
      returning user_id
    )
    insert into notifications (user_id, kind, event_id, title, body)
    select user_id, 'reconfirm', e.id, left('Still coming? ' || e.title, 200),
           'The trek starts on ' || to_char(e.start_date, 'FMDD Mon') || '. Reconfirm you are coming, or drop out now with no penalty. After you reconfirm, dropping out counts as a no-show.'
    from asked;

    with asked as (
      update guide_assignments a
      set reconfirm = 'needed', reconfirm_asked_at = now(), reconfirmed_at = null, host_alerted_at = null
      from guides g
      where a.event_id = e.id and g.id = a.guide_id and g.profile_id is not null and g.profile_id <> e.host_id
        and a.reconfirm is distinct from 'needed'
      returning g.profile_id
    )
    insert into notifications (user_id, kind, event_id, title, body)
    select profile_id, 'guide_reconfirm', e.id, left('Still guiding? ' || e.title, 200),
           'The trek starts on ' || to_char(e.start_date, 'FMDD Mon') || '. Let the group know you are still guiding.'
    from asked;
  end loop;

  -- A guide who hasn't answered in 24 hours: tell the host to call them.
  for r in
    select a.event_id, e2.host_id, e2.title, g.name, coalesce(c.phone, '') as phone
    from guide_assignments a
    join events e2 on e2.id = a.event_id
    join guides g on g.id = a.guide_id
    left join guide_contacts c on c.guide_id = g.id
    where a.reconfirm = 'needed' and a.host_alerted_at is null
      and a.reconfirm_asked_at < now() - interval '24 hours'
      and e2.status = 'open' and e2.end_date >= current_date
  loop
    update guide_assignments set host_alerted_at = now() where event_id = r.event_id;
    perform notify(r.host_id, 'guide_silent', r.event_id, r.name || ' hasn''t reconfirmed ' || r.title,
      'It has been a day. Give them a call' || case when r.phone <> '' then ' on ' || r.phone else '' end || ' to check they are still coming.');
  end loop;

  -- A guide was removed 48 hours ago and nobody replaced them.
  for e in
    select * from events
    where guide_swap_since < now() - interval '48 hours' and status = 'open' and start_date > current_date
    for update
  loop
    update events set guide_swap_since = null, guide_swap_rate = null where id = e.id;
    if e.guide_slot <> 'filled' and has_joiners(e.id) then
      perform apply_big_change(e.id, 'The guide left and there is no new guide yet.');
    end if;
  end loop;

  -- The day after the end: the host marks attendance, everyone can review.
  for e in
    select * from events
    where status = 'open' and attendance_prompt_at is null
      and end_date < current_date and end_date >= current_date - 7
    for update
  loop
    update events set attendance_prompt_at = now() where id = e.id;
    if has_joiners(e.id) or exists (select 1 from guide_assignments where event_id = e.id) then
      perform notify(e.host_id, 'attendance_due', e.id, 'Who made it on ' || e.title || '?',
        'Mark each person as completed or no-show within 7 days. If nobody marks it, nobody gets a strike.');
      insert into notifications (user_id, kind, event_id, title, body)
      select distinct x.uid, 'review_due', e.id, left('How was ' || e.title || '?', 200),
             'Say whether you would trek with each person again. Reviews stay hidden until both sides write one, or for 14 days.'
      from (
        select user_id as uid from memberships where event_id = e.id and status = 'going'
        union
        select g.profile_id from guide_assignments a join guides g on g.id = a.guide_id
        where a.event_id = e.id and g.profile_id is not null
      ) x
      where x.uid is not null;
    end if;
  end loop;

  -- The host's 7 days ran out with people still unmarked: ask the guide.
  for r in
    select e2.id, e2.title, g.profile_id
    from events e2
    join guide_assignments a on a.event_id = e2.id
    join guides g on g.id = a.guide_id
    where e2.status = 'open' and e2.guide_attendance_prompt_at is null
      and e2.end_date < current_date - 7 and e2.end_date >= current_date - 30
      and g.profile_id is not null and g.profile_id <> e2.host_id and g.licence_status = 'verified'
      and exists (select 1 from memberships m where m.event_id = e2.id and m.status = 'going' and m.attendance is null)
  loop
    update events set guide_attendance_prompt_at = now() where id = r.id;
    perform notify(r.profile_id, 'attendance_due', r.id, 'Who made it on ' || r.title || '?',
      'The host did not mark everyone. As the guide, you can mark the rest.');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------

revoke execute on function public.strike_added() from anon, authenticated, public;
revoke execute on function public.void_strike(bigint, text) from anon, authenticated, public;
revoke execute on function public.enforce_standing() from anon, authenticated, public;
revoke execute on function public.check_guide_active() from anon, authenticated, public;
revoke execute on function public.membership_strike() from anon, authenticated, public;
revoke execute on function public.cancel_strike() from anon, authenticated, public;
revoke execute on function public.run_reminders() from anon, authenticated, public;
revoke execute on function public.check_standing(text) from anon, public;
revoke execute on function public.mark_attendance(text, uuid, text) from anon, public;
revoke execute on function public.mark_guide_attendance(text, text) from anon, public;
revoke execute on function public.file_appeal(bigint, text) from anon, public;
revoke execute on function public.write_review(text, uuid, uuid, boolean, text[], text) from anon, public;
revoke execute on function public.attendance_marker(text) from anon, public;

grant execute on function public.check_standing(text) to authenticated;
grant execute on function public.mark_attendance(text, uuid, text) to authenticated;
grant execute on function public.mark_guide_attendance(text, text) to authenticated;
grant execute on function public.file_appeal(bigint, text) to authenticated;
grant execute on function public.write_review(text, uuid, uuid, boolean, text[], text) to authenticated;
grant execute on function public.attendance_marker(text) to authenticated;
grant execute on function public.profile_record(uuid) to anon, authenticated;
grant execute on function public.guide_record(uuid) to anon, authenticated;
grant execute on function public.standing(uuid) to authenticated;
grant execute on function public.review_tags() to anon, authenticated;

grant select on public.strikes, public.sanctions, public.appeals to authenticated;
grant select on public.reviews to anon, authenticated;
