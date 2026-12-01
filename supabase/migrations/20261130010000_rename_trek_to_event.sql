-- Rename "trek" to "event" in the schema.
--
-- In code and the database the listing is an Event (see GLOSSARY.md). People
-- using the app still see the word "trek", so error messages raised below keep
-- saying "trek".
--
-- Renaming a table or column does not rewrite function bodies, so every
-- function that mentions the old names is recreated here. Policies, foreign
-- keys and the realtime publication follow the rename on their own.

-- ---------------------------------------------------------------------------
-- tables and columns
-- ---------------------------------------------------------------------------

alter table public.treks rename to events;

alter table public.memberships rename column trek_id to event_id;
alter table public.join_requests rename column trek_id to event_id;
alter table public.messages rename column trek_id to event_id;
alter table public.saves rename column trek_id to event_id;
alter table public.posts rename column trek_id to event_id;

-- Constraint and index names: treks_* -> events_*, *_trek_* -> *_event_*.
do $$
declare
  r record;
begin
  for r in
    select c.conname, cl.relname
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    where n.nspname = 'public' and c.conname ~ 'trek'
  loop
    execute format('alter table public.%I rename constraint %I to %I',
      r.relname, r.conname, replace(r.conname, 'trek', 'event'));
  end loop;

  for r in
    select i.relname
    from pg_class i
    join pg_namespace n on n.oid = i.relnamespace
    where n.nspname = 'public' and i.relkind = 'i' and i.relname ~ 'trek'
  loop
    execute format('alter index public.%I rename to %I', r.relname, replace(r.relname, 'trek', 'event'));
  end loop;
end $$;

alter trigger on_trek_created on public.events rename to on_event_created;
alter trigger treks_group_fits on public.events rename to events_group_fits;

alter policy "treks are public" on public.events rename to "events are public";
alter policy "host creates trek" on public.events rename to "host creates event";
alter policy "host edits trek" on public.events rename to "host edits event";
alter policy "host deletes trek" on public.events rename to "host deletes event";
alter policy "save a trek" on public.saves rename to "save an event";
alter policy "unsave a trek" on public.saves rename to "unsave an event";

-- Reports name what they are about.
alter table public.reports drop constraint reports_target_type_check;
update public.reports set target_type = 'event' where target_type = 'trek';
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('event', 'user', 'message'));

-- ---------------------------------------------------------------------------
-- is_host / is_going: parameter names change, so drop them with the policies
-- that use them and put those policies back.
-- ---------------------------------------------------------------------------

drop policy "see members" on public.memberships;
drop policy "see own or hosted requests" on public.join_requests;
drop policy "read messages" on public.messages;
drop policy "send messages" on public.messages;

drop function public.is_host(text);
drop function public.is_going(text);

create function public.is_host(p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = p_event and host_id = auth.uid());
$$;

create function public.is_going(p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships
    where event_id = p_event and user_id = auth.uid() and status = 'going'
  );
$$;

create policy "see members" on public.memberships for select
  using (status not in ('left', 'removed') or user_id = auth.uid() or public.is_host(event_id));

-- A request is visible to the person who sent it and to the host. Nobody else.
create policy "see own or hosted requests" on public.join_requests for select
  using (user_id = auth.uid() or public.is_host(event_id));

create policy "read messages" on public.messages for select
  using (channel = 'public' or public.is_going(event_id));
create policy "send messages" on public.messages for insert
  with check (
    auth.uid() = user_id
    and (channel = 'public' or public.is_going(event_id))
  );

-- ---------------------------------------------------------------------------
-- helpers and triggers
-- ---------------------------------------------------------------------------

create or replace function public.add_host_membership() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into memberships (event_id, user_id, status) values (new.id, new.host_id, 'going');
  return new;
end $$;

drop function public.group_count(text);

-- People the group has to hold right now: everyone going, plus the guide place
-- while it is held. Guide Assignments will replace the held place later.
create function public.group_count(p_event text) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from memberships where event_id = p_event and status = 'going')
       + (select case when guide_slot = 'open' then 1 else 0 end from events where id = p_event);
$$;

create or replace function public.expire_stale_requests() returns void
language sql security definer set search_path = public as $$
  update join_requests set status = 'expired', decided_at = now()
  where status = 'pending' and expires_at <= now();
  update join_requests r set status = 'expired', decided_at = now()
  from events e
  where r.event_id = e.id and r.status = 'waitlisted' and e.start_date <= current_date;
$$;

create or replace function public.check_group_fits() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  going int;
  needed int;
begin
  if new.capacity is null then return new; end if;
  select count(*) into going from memberships where event_id = new.id and status = 'going';
  needed := going + case when new.guide_slot = 'open' then 1 else 0 end;
  if new.capacity < needed then
    raise exception 'The group already holds % people%. Group size can''t be less than that.',
      needed, case when new.guide_slot = 'open' then ', counting the place held for a guide' else '' end;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- join, withdraw, respond, leave
-- ---------------------------------------------------------------------------

drop function public.join_trek(text, text);
drop function public.withdraw_request(text);
drop function public.leave_trek(text);

-- Returns 'pending', 'waitlisted' or 'going' (already in the group).
create function public.join_event(p_event text, p_note text default '')
returns text
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  existing text;
  open_status text;
  pending_count int;
  new_status text;
begin
  if auth.uid() is null then raise exception 'Sign in to join a trek'; end if;
  perform expire_stale_requests();

  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if e.host_id = auth.uid() then raise exception 'You are hosting this trek'; end if;

  select status into existing from memberships where event_id = p_event and user_id = auth.uid();
  if existing = 'going' then return 'going'; end if;
  if existing = 'removed' then raise exception 'The host removed you from this group'; end if;

  select status into open_status from join_requests
  where event_id = p_event and user_id = auth.uid() and status in ('pending', 'waitlisted');
  if found then return open_status; end if;

  if exists (select 1 from join_requests
             where event_id = p_event and user_id = auth.uid() and status = 'declined') then
    raise exception 'The host declined your request';
  end if;

  if e.capacity is not null and group_count(p_event) >= e.capacity then
    new_status := 'waitlisted';
  else
    select count(*) into pending_count from join_requests
    where user_id = auth.uid() and status = 'pending';
    if pending_count >= 3 then
      raise exception 'You already have 3 requests waiting for an answer. Withdraw one or wait for a reply.';
    end if;
    new_status := 'pending';
  end if;

  insert into join_requests (event_id, user_id, status, note, expires_at)
  values (p_event, auth.uid(), new_status, left(coalesce(p_note, ''), 500),
          case when new_status = 'pending' then now() + interval '72 hours' end);
  return new_status;
end $$;

create function public.withdraw_request(p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update join_requests set status = 'withdrawn', decided_at = now()
  where event_id = p_event and user_id = auth.uid() and status in ('pending', 'waitlisted');
end $$;

-- The host approves or declines a pending or waitlisted request.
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
  on conflict (event_id, user_id) do update set status = 'going', created_at = now();
  update join_requests set status = 'approved', decided_at = now() where id = p_request;
end $$;

create function public.leave_event(p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.is_host(p_event) then
    raise exception 'Hosts cannot leave their own trek. Cancel it instead.';
  end if;
  update memberships set status = 'left'
  where event_id = p_event and user_id = auth.uid() and status = 'going';
end $$;

-- ---------------------------------------------------------------------------
-- inbox: kind is now 'event' or 'dm'
-- ---------------------------------------------------------------------------

create or replace function public.my_inbox()
returns table (
  kind text,
  id text,
  title text,
  region text,
  cover_seed integer,
  cover_url text,
  avatar_url text,
  last_body text,
  last_sender text,
  last_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select 'event', e.id, e.title, e.region, e.cover_seed, e.cover_url, null::text,
         lm.body, lp.name, coalesce(lm.created_at, m.created_at)
  from memberships m
  join events e on e.id = m.event_id
  left join lateral (
    select body, user_id, created_at from messages
    where event_id = e.id and channel = 'group'
    order by created_at desc limit 1
  ) lm on true
  left join profiles lp on lp.id = lm.user_id
  where m.user_id = auth.uid() and m.status = 'going'

  union all

  select 'dm', p.id::text, p.name, null, null, null, p.avatar_url,
         d.body, case when d.sender_id = auth.uid() then 'You' else p.name end, d.created_at
  from (
    select distinct on (other) *
    from (
      select dm.*, case when sender_id = auth.uid() then recipient_id else sender_id end as other
      from direct_messages dm
      where auth.uid() in (sender_id, recipient_id)
    ) x
    order by other, created_at desc
  ) d
  join profiles p on p.id = d.other

  order by 10 desc;
$$;

-- ---------------------------------------------------------------------------
-- grants for the recreated functions
-- ---------------------------------------------------------------------------

revoke execute on function public.join_event(text, text) from anon, public;
revoke execute on function public.withdraw_request(text) from anon, public;
revoke execute on function public.leave_event(text) from anon, public;
revoke execute on function public.group_count(text) from public;

grant execute on function public.join_event(text, text) to authenticated;
grant execute on function public.withdraw_request(text) to authenticated;
grant execute on function public.leave_event(text) to authenticated;
grant execute on function public.group_count(text) to anon, authenticated;
grant execute on function public.is_host(text) to anon, authenticated;
grant execute on function public.is_going(text) to anon, authenticated;
