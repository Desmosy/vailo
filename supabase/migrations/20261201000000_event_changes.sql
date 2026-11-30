-- Changing an Event (slice 6): edits, big and small changes, reconfirming,
-- removal, late drop-outs, cancellation and in-app notifications.
--
--   * A host edits an event through edit_event(). Direct updates to the events
--     table are now limited to group size and the guide place.
--   * Big change = anything that changes what a member pays, where, when or who
--     with: dates, route, attaching or removing the guide once people have
--     joined, raising the guide's fee, turning women-only on or off, raising
--     the rough cost by more than 10%. Everyone in the group is asked to
--     reconfirm, and dropping out after a big change is never a Strike.
--   * Small change = anything else (meeting point, description, cover, group
--     size, swapping to another guide at the same or lower fee). Members are
--     told. Raising the minimum level only affects new requests.
--   * Swapping guides: removing the guide starts a 48-hour window. A new guide
--     at the same or lower fee inside it is a small change. Otherwise, or a
--     higher fee, it is a big change.
--   * Three days before the start every member, and the guide if they have an
--     account, is asked to reconfirm. A guide who hasn't answered in 24 hours
--     triggers an alert to the host to call them. Silence alone is no Strike.
--   * Leaving before reconfirming is free. Leaving after reconfirming counts as
--     a no-show (membership status 'no_show'); slice 7 turns those into Strikes.
--   * A host can remove a member before the start, with a private reason only
--     Staff can read. It is not a Strike.
--   * Cancelling notifies everyone, and the count shows on the host's profile.
--
-- Reconfirming is kept in its own columns rather than the 'needs_reconfirm'
-- membership status, so a member who is asked still holds their place and
-- keeps the group chat while they decide.
--
-- Timed work (the 3-day prompt, the guide's 24 hours, the swap window, lapsing
-- guide offers) runs from run_reminders(), every 15 minutes with pg_cron.

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent',
    'guide_changed', 'removed', 'cancelled', 'member_left', 'place_free',
    'request_new', 'request_approved', 'request_declined'
  )),
  event_id text references public.events (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
create policy "see own notifications" on public.notifications for select using (user_id = auth.uid());
-- No insert/update/delete policies: notify() writes them, mark_notifications_read() reads them off.

create function public.notify(p_user uuid, p_kind text, p_event text, p_title text, p_body text default '')
returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, event_id, title, body)
  select p_user, p_kind, p_event, left(p_title, 200), left(coalesce(p_body, ''), 1000)
  where p_user is not null;
$$;

-- Everyone in the group (members going, and the guide if they have an account),
-- except p_skip, usually the person who made the change.
create function public.notify_group(p_event text, p_kind text, p_title text, p_body text, p_skip uuid default null)
returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, event_id, title, body)
  select distinct x.uid, p_kind, p_event, left(p_title, 200), left(coalesce(p_body, ''), 1000)
  from (
    select user_id as uid from memberships where event_id = p_event and status = 'going'
    union
    select g.profile_id from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and g.profile_id is not null
  ) x
  where x.uid is not null and x.uid is distinct from p_skip;
$$;

create function public.mark_notifications_read(p_ids bigint[] default null) returns void
language sql security definer set search_path = public as $$
  update notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
$$;

create function public.first_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(split_part(btrim(name), ' ', 1), ''), 'Someone') from profiles where id = p_user;
$$;

-- '12 Dec' or '12 Dec to 23 Dec'.
create function public.day_range(p_start date, p_end date) returns text
language sql immutable as $$
  select case when p_start = p_end then to_char(p_start, 'FMDD Mon')
              else to_char(p_start, 'FMDD Mon') || ' to ' || to_char(p_end, 'FMDD Mon') end;
$$;

-- ---------------------------------------------------------------------------
-- new columns
-- ---------------------------------------------------------------------------

alter table public.memberships
  -- 'needed' while the member is asked to reconfirm, 'done' once they have.
  add column reconfirm text check (reconfirm in ('needed', 'done')),
  add column reconfirm_reason text check (reconfirm_reason in ('big_change', 'starting_soon')),
  add column reconfirm_asked_at timestamptz,
  add column reconfirmed_at timestamptz,
  add column left_at timestamptz,
  add constraint memberships_reconfirm_reason check ((reconfirm is null) = (reconfirm_reason is null));

alter table public.guide_assignments
  add column reconfirm text check (reconfirm in ('needed', 'done')),
  add column reconfirm_asked_at timestamptz,
  add column reconfirmed_at timestamptz,
  -- When the host was told the guide hadn't answered in 24 hours.
  add column host_alerted_at timestamptz;

alter table public.events
  add column big_change_at timestamptz,
  add column big_change_summary text check (char_length(big_change_summary) <= 400),
  -- Set when the 3-day reconfirm prompt went out. Cleared when the dates move.
  add column start_prompt_at timestamptz,
  -- A guide was removed and the host may swap in another (48 hours).
  add column guide_swap_since timestamptz,
  add column guide_swap_rate integer,
  add column cancelled_at timestamptz;

-- Why a host removed someone. Only Staff can read it.
create table public.member_removals (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  removed_by uuid references public.profiles (id) on delete set null,
  reason text not null check (char_length(reason) between 3 and 1000),
  created_at timestamptz not null default now()
);

create index member_removals_user_idx on public.member_removals (user_id);

alter table public.member_removals enable row level security;
create policy "staff read removals" on public.member_removals for select using (public.is_staff());

-- ---------------------------------------------------------------------------
-- direct updates: only group size and the guide place
-- ---------------------------------------------------------------------------

revoke update on public.events from authenticated, anon;
grant update (capacity, guide_slot) on public.events to authenticated;

-- ---------------------------------------------------------------------------
-- big changes
-- ---------------------------------------------------------------------------

create function public.has_joiners(p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join events e on e.id = m.event_id
    where m.event_id = p_event and m.status = 'going' and m.user_id <> e.host_id
  );
$$;

-- Everyone in the group reconfirms or drops out with no penalty.
create function public.apply_big_change(p_event text, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  select * into e from events where id = p_event;
  if not found then return; end if;

  update events set big_change_at = now(), big_change_summary = left(p_summary, 400) where id = p_event;

  update memberships
  set reconfirm = 'needed', reconfirm_reason = 'big_change', reconfirm_asked_at = now(), reconfirmed_at = null
  where event_id = p_event and status = 'going' and user_id <> e.host_id;

  update guide_assignments a
  set reconfirm = 'needed', reconfirm_asked_at = now(), reconfirmed_at = null, host_alerted_at = null
  from guides g
  where a.event_id = p_event and g.id = a.guide_id and g.profile_id is not null and g.profile_id <> e.host_id;

  perform notify_group(p_event, 'big_change', 'Please reconfirm: ' || e.title,
    p_summary || ' Reconfirm if you are still in, or drop out with no penalty.', e.host_id);
end $$;

-- ---------------------------------------------------------------------------
-- editing
-- ---------------------------------------------------------------------------

-- p_changes holds only the fields being changed. Returns
-- {"kind": "big" | "small" | "none", "changes": [...]}.
create function public.edit_event(p_event text, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  n events%rowtype;
  big text[] := '{}';
  small text[] := '{}';
  who text;
  summary text;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started, so it can''t be changed.'; end if;

  n := e;
  if p_changes ? 'title' then n.title := btrim(p_changes ->> 'title'); end if;
  if p_changes ? 'region' then n.region := p_changes ->> 'region'; end if;
  if p_changes ? 'route_key' then n.route_key := p_changes ->> 'route_key'; end if;
  if p_changes ? 'start_point' then n.start_point := btrim(p_changes ->> 'start_point'); end if;
  if p_changes ? 'start_date' then n.start_date := (p_changes ->> 'start_date')::date; end if;
  if p_changes ? 'end_date' then n.end_date := (p_changes ->> 'end_date')::date; end if;
  if p_changes ? 'flexible_dates' then n.flexible_dates := (p_changes ->> 'flexible_dates')::boolean; end if;
  if p_changes ? 'difficulty' then n.difficulty := p_changes ->> 'difficulty'; end if;
  if p_changes ? 'max_altitude_m' then n.max_altitude_m := (p_changes ->> 'max_altitude_m')::int; end if;
  if p_changes ? 'budget_usd' then n.budget_usd := (p_changes ->> 'budget_usd')::int; end if;
  if p_changes ? 'description' then n.description := btrim(p_changes ->> 'description'); end if;
  if p_changes ? 'cover_url' then n.cover_url := p_changes ->> 'cover_url'; end if;
  if p_changes ? 'min_level' then n.min_level := p_changes ->> 'min_level'; end if;
  if p_changes ? 'women_only' then n.women_only := (p_changes ->> 'women_only')::boolean; end if;
  if p_changes ? 'female_guide_only' then n.female_guide_only := (p_changes ->> 'female_guide_only')::boolean; end if;
  if not n.women_only then n.female_guide_only := false; end if;

  if n.start_date <= current_date then raise exception 'The new start date has to be after today.'; end if;

  -- Big: what a member pays, where, when, or who with.
  if (n.start_date, n.end_date) is distinct from (e.start_date, e.end_date) then
    big := big || ('the dates moved to ' || day_range(n.start_date, n.end_date));
  end if;
  if (n.region, n.route_key) is distinct from (e.region, e.route_key) then
    big := big || 'the route changed'::text;
  end if;
  if n.women_only is distinct from e.women_only then
    big := big || case when n.women_only then 'it is now for women only' else 'it is no longer women only' end;
  end if;
  if n.budget_usd is not null and n.budget_usd > coalesce(e.budget_usd, 0) * 1.1 then
    big := big || ('the rough cost went up to $' || n.budget_usd || ' each');
  end if;

  -- Small: everything else members would want to know about.
  if n.title is distinct from e.title then small := small || 'the name'::text; end if;
  if n.start_point is distinct from e.start_point then small := small || ('the meeting point (now ' || n.start_point || ')'); end if;
  if n.description is distinct from e.description then small := small || 'the plan'::text; end if;
  if n.cover_url is distinct from e.cover_url then small := small || 'the cover picture'::text; end if;
  if n.difficulty is distinct from e.difficulty then small := small || 'how hard it is'::text; end if;
  if n.max_altitude_m is distinct from e.max_altitude_m then small := small || 'the highest point'::text; end if;
  if n.flexible_dates is distinct from e.flexible_dates then small := small || 'whether the dates can move'::text; end if;
  if n.budget_usd is distinct from e.budget_usd and not (n.budget_usd is not null and n.budget_usd > coalesce(e.budget_usd, 0) * 1.1) then
    small := small || 'the rough cost'::text;
  end if;
  -- Minimum level and female guide only don't change anything for people
  -- already in, so they are saved without telling anyone.

  update events set
    title = n.title, region = n.region, route_key = n.route_key, start_point = n.start_point,
    start_date = n.start_date, end_date = n.end_date, flexible_dates = n.flexible_dates,
    difficulty = n.difficulty, max_altitude_m = n.max_altitude_m, budget_usd = n.budget_usd,
    description = n.description, cover_url = n.cover_url, min_level = n.min_level,
    women_only = n.women_only, female_guide_only = n.female_guide_only,
    -- New dates mean a new 3-day prompt.
    start_prompt_at = case when n.start_date <> e.start_date then null else start_prompt_at end
  where id = p_event;

  who := first_name(auth.uid());
  if array_length(big, 1) > 0 then
    summary := who || ' changed the trek: ' || array_to_string(big, ', ') || '.';
    if has_joiners(p_event) then perform apply_big_change(p_event, summary); end if;
    return jsonb_build_object('kind', 'big', 'changes', to_jsonb(big || small));
  elsif array_length(small, 1) > 0 then
    perform notify_group(p_event, 'small_change', e.title || ' was updated',
      who || ' changed ' || array_to_string(small, ', ') || '.', auth.uid());
    return jsonb_build_object('kind', 'small', 'changes', to_jsonb(small));
  end if;
  return jsonb_build_object('kind', 'none', 'changes', '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- guide changes
-- ---------------------------------------------------------------------------

-- Attaching a guide once people have joined is a big change, unless it
-- replaces a guide removed in the last 48 hours at the same or a lower fee.
-- Rows written with no signed-in user (seed data, our own scripts) are skipped.
create function public.guide_assigned_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  gname text;
begin
  if auth.uid() is null then return null; end if;
  select * into e from events where id = new.event_id;
  if not found or e.status <> 'open' or e.start_date <= current_date then return null; end if;
  select name into gname from guides where id = new.guide_id;

  if e.guide_swap_since is not null then
    update events set guide_swap_since = null, guide_swap_rate = null where id = e.id;
    if new.rate_usd is null or (e.guide_swap_rate is not null and new.rate_usd <= e.guide_swap_rate) then
      perform notify_group(e.id, 'guide_changed', 'New guide on ' || e.title,
        gname || ' is the new guide, at the same fee or less.', auth.uid());
      return null;
    end if;
    if has_joiners(e.id) then
      perform apply_big_change(e.id, gname || ' is the new guide, at a higher fee than before.');
    end if;
    return null;
  end if;

  if has_joiners(e.id) then
    perform apply_big_change(e.id, gname || ' was added as the guide. Your share of the guide fee changes.');
  end if;
  return null;
end $$;

create function public.guide_removed_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  gname text;
begin
  if auth.uid() is null then return null; end if;
  select * into e from events where id = old.event_id;
  if not found or e.status <> 'open' or e.start_date <= current_date or not has_joiners(e.id) then return null; end if;
  select name into gname from guides where id = old.guide_id;

  if e.guide_swap_since is null then
    update events set guide_swap_since = now(), guide_swap_rate = old.rate_usd where id = e.id;
  end if;
  perform notify_group(e.id, 'guide_changed', 'The guide left ' || e.title,
    gname || ' is no longer guiding this trek. If there is no new guide at the same fee or less within 2 days, everyone is asked to reconfirm.',
    auth.uid());
  return null;
end $$;

create trigger guide_assignments_change_in after insert on public.guide_assignments
  for each row execute function public.guide_assigned_change();
create trigger guide_assignments_change_out after delete on public.guide_assignments
  for each row execute function public.guide_removed_change();

-- The host sets or changes the guide's fee. Raising it is a big change.
create function public.set_guide_rate(p_event text, p_rate integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  a guide_assignments%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  select * into a from guide_assignments where event_id = p_event;
  if not found then raise exception 'This trek has no guide'; end if;
  if p_rate is not null and (p_rate < 0 or p_rate > 20000) then raise exception 'The fee should be between $0 and $20,000.'; end if;
  if p_rate is not distinct from a.rate_usd then return; end if;

  update guide_assignments set rate_usd = p_rate where event_id = p_event;

  if not has_joiners(p_event) then return; end if;
  if p_rate is not null and p_rate > coalesce(a.rate_usd, 0) then
    perform apply_big_change(p_event, first_name(auth.uid()) || ' raised the guide fee to $' || p_rate || ' for the trek.');
  else
    perform notify_group(p_event, 'small_change', e.title || ' was updated',
      case when p_rate is null then 'The guide fee was cleared.' else 'The guide fee went down to $' || p_rate || ' for the trek.' end,
      auth.uid());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- reconfirming, leaving, removal
-- ---------------------------------------------------------------------------

create function public.reconfirm_event(p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update memberships set reconfirm = 'done', reconfirmed_at = now(),
         reconfirm_reason = coalesce(reconfirm_reason, 'starting_soon')
  where event_id = p_event and user_id = auth.uid() and status = 'going';
  if found then return; end if;

  update guide_assignments a set reconfirm = 'done', reconfirmed_at = now()
  from guides g
  where a.event_id = p_event and g.id = a.guide_id and g.profile_id = auth.uid();
  if not found then raise exception 'You are not in this group'; end if;
end $$;

-- Leaving before reconfirming (or after a big change) is free. Leaving after
-- reconfirming counts as a no-show. Returns 'free', 'late' or 'not_in'.
drop function public.leave_event(text);
create function public.leave_event(p_event text) returns text
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  m memberships%rowtype;
  late boolean;
  waiting int;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id = auth.uid() then raise exception 'Hosts cannot leave their own trek. Cancel it instead.'; end if;
  select * into m from memberships where event_id = p_event and user_id = auth.uid() and status = 'going';
  if not found then return 'not_in'; end if;
  if e.end_date < current_date then raise exception 'This trek has finished.'; end if;

  late := m.reconfirm = 'done';
  update memberships set status = case when late then 'no_show' else 'left' end, left_at = now()
  where event_id = p_event and user_id = auth.uid();

  -- Quiet leave: only the host is told, and never a reason.
  perform notify(e.host_id, 'member_left', p_event, first_name(auth.uid()) || ' left ' || e.title, '');
  select count(*) into waiting from join_requests where event_id = p_event and status = 'waitlisted';
  if waiting > 0 then
    perform notify(e.host_id, 'place_free', p_event, 'A place opened up on ' || e.title,
      case when waiting = 1 then '1 person is on the waitlist.' else waiting || ' people are on the waitlist.' end);
  end if;
  return case when late then 'late' else 'free' end;
end $$;

create function public.remove_member(p_event text, p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if p_user = e.host_id then raise exception 'You can''t remove yourself. Cancel the trek instead.'; end if;
  if e.start_date <= current_date then
    raise exception 'The trek has started. To take someone out of the group now, report them and our team will step in.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a short reason. Only our team sees it.'; end if;

  update memberships set status = 'removed', left_at = now()
  where event_id = p_event and user_id = p_user and status = 'going';
  if not found then raise exception 'This person is not in the group'; end if;

  insert into member_removals (event_id, user_id, removed_by, reason)
  values (p_event, p_user, auth.uid(), left(btrim(p_reason), 1000));

  perform notify(p_user, 'removed', p_event, 'You were removed from ' || e.title,
    'The host took you out of the group. This is not a strike. If you think it was unfair, you can report the host from the trek page.');
end $$;

-- ---------------------------------------------------------------------------
-- cancelling
-- ---------------------------------------------------------------------------

create function public.cancel_event(p_event text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  body text;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if e.status <> 'open' then raise exception 'This trek was already cancelled'; end if;
  if e.end_date < current_date then raise exception 'This trek has finished.'; end if;

  update events set status = 'cancelled', cancelled_at = now() where id = p_event;

  body := first_name(auth.uid()) || ' cancelled the trek on ' || day_range(e.start_date, e.end_date)
          || '. Open it to see similar treks on nearby dates.';
  perform notify_group(p_event, 'cancelled', e.title || ' was cancelled', body, auth.uid());

  -- People still waiting for an answer.
  insert into notifications (user_id, kind, event_id, title, body)
  select user_id, 'cancelled', p_event, left(e.title || ' was cancelled', 200), body
  from join_requests where event_id = p_event and status in ('pending', 'waitlisted');
  update join_requests set status = 'expired', decided_at = now()
  where event_id = p_event and status in ('pending', 'waitlisted');

  update guide_offers set status = 'lapsed', decided_at = now() where event_id = p_event and status = 'open';
end $$;

-- ---------------------------------------------------------------------------
-- join request notifications
-- ---------------------------------------------------------------------------

create function public.join_request_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  if auth.uid() is null then return null; end if;
  select * into e from events where id = new.event_id;
  if tg_op = 'INSERT' then
    perform notify(e.host_id, 'request_new', e.id,
      first_name(new.user_id) || case when new.status = 'waitlisted' then ' joined the waitlist for ' else ' asked to join ' end || e.title,
      left(new.note, 300));
  elsif new.status is distinct from old.status and new.status = 'approved' then
    perform notify(new.user_id, 'request_approved', e.id, 'You are in: ' || e.title, 'The group chat is open.');
  elsif new.status is distinct from old.status and new.status = 'declined' then
    perform notify(new.user_id, 'request_declined', e.id, 'Your request for ' || e.title || ' was declined', '');
  end if;
  return null;
end $$;

create trigger join_requests_notify after insert or update of status on public.join_requests
  for each row execute function public.join_request_notify();

-- Approving someone who left before: reset what they had reconfirmed.
create or replace function public.respond_to_request(p_request bigint, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r join_requests%rowtype;
  e events%rowtype;
begin
  perform expire_stale_requests();

  select * into r from join_requests where id = p_request;
  if not found then raise exception 'Request not found'; end if;
  select * into e from events where id = r.event_id for update;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if r.status = 'expired' then raise exception 'This request ran out of time'; end if;
  if r.status not in ('pending', 'waitlisted') then raise exception 'This request was already answered'; end if;

  if not p_approve then
    update join_requests set status = 'declined', decided_at = now() where id = p_request;
    return;
  end if;

  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.capacity is not null and group_count(e.id) >= e.capacity then
    raise exception 'The group is full. Raise the group size or wait for someone to leave.';
  end if;

  insert into memberships (event_id, user_id, status) values (e.id, r.user_id, 'going')
  on conflict (event_id, user_id) do update
    set status = 'going', created_at = now(), left_at = null,
        reconfirm = null, reconfirm_reason = null, reconfirm_asked_at = null, reconfirmed_at = null;
  update join_requests set status = 'approved', decided_at = now() where id = p_request;
end $$;

-- ---------------------------------------------------------------------------
-- timed work
-- ---------------------------------------------------------------------------

-- Lapse open guide offers once a trek has started, as well as stale requests.
create or replace function public.expire_stale_requests() returns void
language sql security definer set search_path = public as $$
  update join_requests set status = 'expired', decided_at = now()
  where status = 'pending' and expires_at <= now();
  update join_requests r set status = 'expired', decided_at = now()
  from events e
  where r.event_id = e.id and r.status = 'waitlisted' and e.start_date <= current_date;
  update guide_offers o set status = 'lapsed', decided_at = now()
  from events e
  where o.event_id = e.id and o.status = 'open' and e.start_date <= current_date;
$$;

create function public.run_reminders() returns void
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
end $$;

create extension if not exists pg_cron;
select cron.schedule('vailo-reminders', '*/15 * * * *', 'select public.run_reminders()');

-- ---------------------------------------------------------------------------
-- grants and realtime
-- ---------------------------------------------------------------------------

revoke execute on function public.notify(uuid, text, text, text, text) from anon, authenticated, public;
revoke execute on function public.notify_group(text, text, text, text, uuid) from anon, authenticated, public;
revoke execute on function public.apply_big_change(text, text) from anon, authenticated, public;
revoke execute on function public.run_reminders() from anon, authenticated, public;
revoke execute on function public.guide_assigned_change() from anon, authenticated, public;
revoke execute on function public.guide_removed_change() from anon, authenticated, public;
revoke execute on function public.join_request_notify() from anon, authenticated, public;
revoke execute on function public.first_name(uuid) from anon, authenticated, public;

revoke execute on function public.edit_event(text, jsonb) from anon, public;
revoke execute on function public.set_guide_rate(text, integer) from anon, public;
revoke execute on function public.reconfirm_event(text) from anon, public;
revoke execute on function public.leave_event(text) from anon, public;
revoke execute on function public.remove_member(text, uuid, text) from anon, public;
revoke execute on function public.cancel_event(text) from anon, public;
revoke execute on function public.mark_notifications_read(bigint[]) from anon, public;

grant execute on function public.edit_event(text, jsonb) to authenticated;
grant execute on function public.set_guide_rate(text, integer) to authenticated;
grant execute on function public.reconfirm_event(text) to authenticated;
grant execute on function public.leave_event(text) to authenticated;
grant execute on function public.remove_member(text, uuid, text) to authenticated;
grant execute on function public.cancel_event(text) to authenticated;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

grant select on public.notifications to authenticated;
grant select on public.member_removals to authenticated;

alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.events;
