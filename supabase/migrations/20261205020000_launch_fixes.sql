-- Launch-blocking fixes from scenario testing (Desmosy/vailo#19).
-- Tests: supabase/tests/launch_fixes.test.sql (`supabase test db`).
--
--   G04  A new account can't take over a licence number that is already on Vailo.
--        Staff link it by hand once they've checked the person owns it.
--   G12  remove_guide: `a.guide_id = my_guide_id()` was null for people with no
--   R10  guide record, and `not (false or null)` never raised. Same in file_appeal.
--   G08  A suspended guide is no longer the trek's guide for chat and medical info.
--   T08  Hosts can't delete treks. Cancelling is the only way, so notices, strikes
--        and history are kept. Signed-out visitors lose write grants on events.
--   D07  New treks must start after today (seed and service inserts are exempt).
--   C08  Leaving a cancelled trek is a free leave: no strike, no "late".
--   R06  A request from someone who is banned or blocked can't be approved.
--   J06  A request can't be approved once the trek has started.
--   R05  Voiding a strike lifts any later block, ban or guide suspension that the
--        remaining strikes no longer reach. Safety bans are never touched.
--   J07  The 3-pending-requests limit is held by the database, with a per-person
--        lock, so simultaneous requests on different treks can't get past it.

-- G04 ------------------------------------------------------------------------
create or replace function public.register_as_guide(p_licence text, p_name text, p_phone text default '', p_gender text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  lic text := upper(btrim(coalesce(p_licence, '')));
  g guides%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(lic) < 3 then raise exception 'Enter your licence number.'; end if;
  if exists (select 1 from guides where profile_id = auth.uid()) then
    raise exception 'Your account already has a guide licence.';
  end if;

  -- A licence already on Vailo (added by a host, or by Staff) is linked to an
  -- account only by Staff, after they've checked it belongs to that person.
  if exists (select 1 from guides where licence_number = lic) then
    raise exception 'This licence number is already on Vailo. Contact us and we''ll link it to your account.';
  end if;

  insert into guides (licence_number, name, gender, profile_id, created_by)
  values (lic, btrim(p_name), p_gender, auth.uid(), auth.uid())
  returning * into g;

  if coalesce(btrim(p_phone), '') <> '' then
    insert into guide_contacts (guide_id, phone) values (g.id, btrim(p_phone))
    on conflict (guide_id) do update set phone = excluded.phone;
  end if;
  return g.id;
end $$;

-- G12 ------------------------------------------------------------------------
create or replace function public.remove_guide(p_event text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  e events%rowtype;
  a guide_assignments%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  select * into a from guide_assignments where event_id = p_event;
  if not found then raise exception 'This trek has no guide'; end if;
  -- coalesce: with no guide record my_guide_id() is null, and a null here
  -- used to skip the check entirely.
  if not (coalesce(e.host_id = auth.uid(), false) or coalesce(a.guide_id = my_guide_id(), false)) then
    raise exception 'Only the host or the guide can do this';
  end if;
  -- A host who guided their own trek freed a place. Taking it back must fit.
  if host_is_guide(p_event) and e.capacity is not null
     and e.capacity < (select count(*) from memberships where event_id = p_event and status = 'going') + 1 then
    raise exception 'The group is full. Make it bigger first, so there is room for another guide.';
  end if;
  delete from guide_assignments where event_id = p_event;
end $$;

-- R10 ------------------------------------------------------------------------
create or replace function public.file_appeal(p_sanction bigint, p_body text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  s sanctions%rowtype;
  mine uuid := my_guide_id();
begin
  select * into s from sanctions where id = p_sanction;
  if not found or not coalesce(s.user_id = auth.uid() or (mine is not null and s.guide_id = mine), false) then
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

-- G08 ------------------------------------------------------------------------
create or replace function public.is_event_guide(p_event text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and g.profile_id = auth.uid()
      and g.licence_status = 'verified' and g.suspended_at is null
  );
$$;

-- T08 ------------------------------------------------------------------------
drop policy if exists "host deletes event" on public.events;
revoke delete, truncate on public.events from anon, authenticated;
revoke insert on public.events from anon;

-- D07 ------------------------------------------------------------------------
create function public.event_starts_later()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  -- Only people creating treks through the app. Seed data and Staff tools
  -- (no signed-in user) may add past treks.
  if auth.uid() is not null and new.start_date <= current_date then
    raise exception 'Pick a start date after today.';
  end if;
  return new;
end $$;

create trigger events_starts_later
  before insert on public.events
  for each row execute function public.event_starts_later();

-- C08 ------------------------------------------------------------------------
create or replace function public.leave_event(p_event text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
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

  -- The host cancelled: leaving is always free and nobody needs telling.
  if e.status = 'cancelled' then
    update memberships set status = 'left', left_at = now()
    where event_id = p_event and user_id = auth.uid();
    return 'free';
  end if;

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

-- R06, J06 -------------------------------------------------------------------
create or replace function public.respond_to_request(p_request bigint, p_approve boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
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
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if standing(r.user_id) <> 'ok' then
    raise exception 'This person can''t join treks right now. Decline the request instead.';
  end if;
  if e.capacity is not null and group_count(e.id) >= e.capacity then
    raise exception 'The group is full. Raise the group size or wait for someone to leave.';
  end if;

  insert into memberships (event_id, user_id, status) values (e.id, r.user_id, 'going')
  on conflict (event_id, user_id) do update
    set status = 'going', created_at = now(), left_at = null,
        reconfirm = null, reconfirm_reason = null, reconfirm_asked_at = null, reconfirmed_at = null;
  update join_requests set status = 'approved', decided_at = now() where id = p_request;
end $$;

-- R05 ------------------------------------------------------------------------
create or replace function public.void_strike(p_strike bigint, p_note text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  s strikes%rowtype;
  n int;
  why text := 'Strike voided: ' || left(coalesce(p_note, ''), 900);
begin
  update strikes set voided_at = now(), voided_by = auth.uid(), void_note = left(p_note, 1000)
  where id = p_strike and voided_at is null
  returning * into s;
  if not found then return; end if;

  update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = left(p_note, 1000)
  where strike_id = p_strike and lifted_at is null;

  -- Bring later reliability sanctions down to what the remaining strikes reach:
  -- 2 strikes = block, 3 = ban (members); 3 = suspension (guides).
  if s.user_id is not null then
    n := strike_count(s.user_id);
    update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = why
    where user_id = s.user_id and cause = 'reliability' and lifted_at is null
      and ((kind = 'ban' and n < 3) or (kind = 'block' and n < 2));
  else
    n := strike_count(null, s.guide_id);
    if n < 3 then
      update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = why
      where guide_id = s.guide_id and cause = 'reliability' and kind = 'guide_suspended' and lifted_at is null;
      update guides set suspended_at = null where id = s.guide_id;
    end if;
  end if;
end $$;

-- J07 ------------------------------------------------------------------------
create function public.pending_request_limit()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.status <> 'pending' or (tg_op = 'UPDATE' and old.status = 'pending') then
    return new;
  end if;
  -- One person's requests are counted one at a time, across all treks.
  perform pg_advisory_xact_lock(hashtext('pending_requests'), hashtext(new.user_id::text));
  if (select count(*) from join_requests
      where user_id = new.user_id and status = 'pending' and id is distinct from new.id) >= 3 then
    raise exception 'You already have 3 requests waiting for an answer. Withdraw one or wait for a reply.';
  end if;
  return new;
end $$;

create trigger join_requests_pending_limit
  before insert or update of status on public.join_requests
  for each row execute function public.pending_request_limit();
