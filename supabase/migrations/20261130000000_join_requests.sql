-- Joining rules (slice 1).
--
-- A Join Request is someone asking to join an Event. A Membership is a place in
-- the group, created only when the host approves a request. Group size counts
-- the host and the guide. Every trek holds one place for a guide unless the host
-- says there will be no guide.
--
-- Rules, all enforced here:
--   * Approval is always manual.
--   * A person can have at most 3 pending requests at once (waitlisted ones don't count).
--   * A pending request expires 72 hours after it was sent.
--   * A request on a full group goes on the waitlist. Waitlisted requests don't
--     expire at 72 hours; they lapse when the trek starts.
--   * The host can approve a pending or waitlisted request whenever there is room.
--   * The group size can never drop below the people it already has to hold.
--
-- Expiry is applied lazily: every function that reads requests first marks
-- stale ones as expired, and the client treats them as expired on read.

-- ---------------------------------------------------------------------------
-- treks: guide slot, and approval is always on
-- ---------------------------------------------------------------------------

alter table public.treks
  add column guide_slot text not null default 'open' check (guide_slot in ('open', 'none'));

update public.treks set guide_slot = 'none' where guide = 'none';

-- The older `guide` field describes the plan for a guide. Keep the two in step:
-- "no guide" frees the held place, anything else holds it.
alter table public.treks
  add constraint treks_guide_slot_matches check ((guide = 'none') = (guide_slot = 'none'));

alter table public.treks drop column approval_required;

-- ---------------------------------------------------------------------------
-- join_requests
-- ---------------------------------------------------------------------------

create table public.join_requests (
  id bigint generated always as identity primary key,
  trek_id text not null references public.treks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null
    check (status in ('waitlisted', 'pending', 'approved', 'declined', 'expired', 'withdrawn')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  -- Set while pending: when the host's 72 hours run out.
  expires_at timestamptz,
  decided_at timestamptz,
  check (status <> 'pending' or expires_at is not null)
);

-- One open request per person per trek.
create unique index join_requests_one_open
  on public.join_requests (trek_id, user_id) where status in ('waitlisted', 'pending');
create index join_requests_user_idx on public.join_requests (user_id, status);
create index join_requests_trek_idx on public.join_requests (trek_id, status, created_at);

alter table public.join_requests enable row level security;

-- A request is visible to the person who sent it and to the host. Nobody else.
create policy "see own or hosted requests" on public.join_requests for select
  using (user_id = auth.uid() or public.is_host(trek_id));

-- No insert/update/delete policies on purpose: use the functions below.

-- Move old pending and declined memberships across.
insert into public.join_requests (trek_id, user_id, status, note, created_at, expires_at, decided_at)
select trek_id, user_id, status, note, created_at,
       case when status = 'pending' then created_at + interval '72 hours' end,
       case when status = 'declined' then now() end
from public.memberships
where status in ('pending', 'declined');

delete from public.memberships where status in ('pending', 'declined');

-- ---------------------------------------------------------------------------
-- memberships: only people in the group
-- ---------------------------------------------------------------------------

alter table public.memberships drop constraint memberships_status_check;
alter table public.memberships add constraint memberships_status_check
  check (status in ('going', 'needs_reconfirm', 'left', 'removed', 'completed', 'no_show'));
alter table public.memberships drop column note;

drop policy "see members" on public.memberships;
create policy "see members" on public.memberships for select
  using (status not in ('left', 'removed') or user_id = auth.uid() or public.is_host(trek_id));

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------

-- People the group has to hold right now: everyone going, plus the guide place
-- while it is held. Guide Assignments will replace the held place later.
create function public.group_count(p_trek text) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from memberships where trek_id = p_trek and status = 'going')
       + (select case when guide_slot = 'open' then 1 else 0 end from treks where id = p_trek);
$$;

-- Mark requests whose time has run out. Cheap thanks to the status index.
create function public.expire_stale_requests() returns void
language sql security definer set search_path = public as $$
  update join_requests set status = 'expired', decided_at = now()
  where status = 'pending' and expires_at <= now();
  update join_requests r set status = 'expired', decided_at = now()
  from treks t
  where r.trek_id = t.id and r.status = 'waitlisted' and t.start_date <= current_date;
$$;

-- The group size can't go below the people it already holds. Covers the host
-- lowering the size and switching the guide place back on.
create function public.check_group_fits() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  going int;
  needed int;
begin
  if new.capacity is null then return new; end if;
  select count(*) into going from memberships where trek_id = new.id and status = 'going';
  needed := going + case when new.guide_slot = 'open' then 1 else 0 end;
  if new.capacity < needed then
    raise exception 'The group already holds % people%. Group size can''t be less than that.',
      needed, case when new.guide_slot = 'open' then ', counting the place held for a guide' else '' end;
  end if;
  return new;
end $$;

create trigger treks_group_fits before update of capacity, guide_slot on public.treks
  for each row execute function public.check_group_fits();

-- ---------------------------------------------------------------------------
-- join, withdraw, respond, leave
-- ---------------------------------------------------------------------------

drop function public.join_trek(text, text);
drop function public.respond_to_request(text, uuid, boolean);
drop function public.leave_trek(text);

-- Returns 'pending', 'waitlisted' or 'going' (already in the group).
create function public.join_trek(p_trek text, p_note text default '')
returns text
language plpgsql security definer set search_path = public as $$
declare
  t treks%rowtype;
  existing text;
  open_status text;
  pending_count int;
  new_status text;
begin
  if auth.uid() is null then raise exception 'Sign in to join a trek'; end if;
  perform expire_stale_requests();

  select * into t from treks where id = p_trek for update;
  if not found then raise exception 'Trek not found'; end if;
  if t.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if t.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if t.host_id = auth.uid() then raise exception 'You are hosting this trek'; end if;

  select status into existing from memberships where trek_id = p_trek and user_id = auth.uid();
  if existing = 'going' then return 'going'; end if;
  if existing = 'removed' then raise exception 'The host removed you from this group'; end if;

  select status into open_status from join_requests
  where trek_id = p_trek and user_id = auth.uid() and status in ('pending', 'waitlisted');
  if found then return open_status; end if;

  if exists (select 1 from join_requests
             where trek_id = p_trek and user_id = auth.uid() and status = 'declined') then
    raise exception 'The host declined your request';
  end if;

  if t.capacity is not null and group_count(p_trek) >= t.capacity then
    new_status := 'waitlisted';
  else
    select count(*) into pending_count from join_requests
    where user_id = auth.uid() and status = 'pending';
    if pending_count >= 3 then
      raise exception 'You already have 3 requests waiting for an answer. Withdraw one or wait for a reply.';
    end if;
    new_status := 'pending';
  end if;

  insert into join_requests (trek_id, user_id, status, note, expires_at)
  values (p_trek, auth.uid(), new_status, left(coalesce(p_note, ''), 500),
          case when new_status = 'pending' then now() + interval '72 hours' end);
  return new_status;
end $$;

create function public.withdraw_request(p_trek text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update join_requests set status = 'withdrawn', decided_at = now()
  where trek_id = p_trek and user_id = auth.uid() and status in ('pending', 'waitlisted');
end $$;

-- The host approves or declines a pending or waitlisted request.
create function public.respond_to_request(p_request bigint, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r join_requests%rowtype;
  t treks%rowtype;
begin
  perform expire_stale_requests();

  select * into r from join_requests where id = p_request;
  if not found then raise exception 'Request not found'; end if;
  select * into t from treks where id = r.trek_id for update;
  if t.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if r.status = 'expired' then raise exception 'This request ran out of time'; end if;
  if r.status not in ('pending', 'waitlisted') then raise exception 'This request was already answered'; end if;

  if not p_approve then
    update join_requests set status = 'declined', decided_at = now() where id = p_request;
    return;
  end if;

  if t.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if t.capacity is not null and group_count(t.id) >= t.capacity then
    raise exception 'The group is full. Raise the group size or wait for someone to leave.';
  end if;

  insert into memberships (trek_id, user_id, status) values (t.id, r.user_id, 'going')
  on conflict (trek_id, user_id) do update set status = 'going', created_at = now();
  update join_requests set status = 'approved', decided_at = now() where id = p_request;
end $$;

create function public.leave_trek(p_trek text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.is_host(p_trek) then
    raise exception 'Hosts cannot leave their own trek. Cancel it instead.';
  end if;
  update memberships set status = 'left'
  where trek_id = p_trek and user_id = auth.uid() and status = 'going';
end $$;

-- ---------------------------------------------------------------------------
-- grants and realtime
-- ---------------------------------------------------------------------------

revoke execute on function public.join_trek(text, text) from anon, public;
revoke execute on function public.withdraw_request(text) from anon, public;
revoke execute on function public.respond_to_request(bigint, boolean) from anon, public;
revoke execute on function public.leave_trek(text) from anon, public;
revoke execute on function public.expire_stale_requests() from anon, authenticated, public;
revoke execute on function public.check_group_fits() from anon, authenticated, public;

grant execute on function public.join_trek(text, text) to authenticated;
grant execute on function public.withdraw_request(text) to authenticated;
grant execute on function public.respond_to_request(bigint, boolean) to authenticated;
grant execute on function public.leave_trek(text) to authenticated;
grant execute on function public.group_count(text) to anon, authenticated;

grant select on public.join_requests to authenticated;

alter publication supabase_realtime add table public.join_requests;
