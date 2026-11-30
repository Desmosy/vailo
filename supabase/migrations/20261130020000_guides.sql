-- Guides (slice 3).
--
-- A Guide is a licensed trekking guide identified by their licence number, with
-- or without an account (docs/adr/0001-guides-are-licence-records.md).
--
--   guides             the licence record. Public: name, licence, check status.
--   guide_contacts     the guide's phone. Private.
--   guide_offers       a proposal to fill an event's guide slot: the host invites
--                      a guide, or a guide offers themselves. The other side accepts.
--   guide_assignments  the guide on an event. At most one per event.
--   staff_actions      a log of everything staff do.
--
-- Rules, all enforced here:
--   * Every event has a guide slot: 'none' (the host chose no guide), 'open'
--     (one place held, no guide yet) or 'filled' (a guide is assigned).
--   * The guide counts toward group size. A host who guides their own event
--     counts once, so their held place is freed.
--   * Only 'open' slots take offers. Accepting one creates the assignment and
--     lapses the other open offers on that event.
--   * A host can attach a guide who has no account directly by licence number.
--     A guide with an account has to accept the invite.
--   * Only staff can verify or reject a licence. A rejected licence removes the
--     guide from every event that hasn't finished.
--   * A guide gets the group chat only when their licence is verified, their
--     account is linked, and they are assigned to the event.
--
-- Writes go through the functions below. There are no insert/update/delete
-- policies on these tables.

-- ---------------------------------------------------------------------------
-- staff
-- ---------------------------------------------------------------------------

alter table public.profiles add column is_staff boolean not null default false;

-- People may edit their own profile, but never the staff flag.
revoke update on public.profiles from authenticated;
grant update (name, country, bio, experience, avatar_url) on public.profiles to authenticated;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_staff from profiles where id = auth.uid()), false);
$$;

create table public.staff_actions (
  id bigint generated always as identity primary key,
  staff_id uuid not null references public.profiles (id),
  action text not null check (char_length(action) between 2 and 60),
  target_type text not null check (char_length(target_type) between 2 and 40),
  target_id text not null,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

create index staff_actions_target_idx on public.staff_actions (target_type, target_id, created_at);

alter table public.staff_actions enable row level security;
create policy "staff read the log" on public.staff_actions for select using (public.is_staff());

-- ---------------------------------------------------------------------------
-- guides
-- ---------------------------------------------------------------------------

create table public.guides (
  id uuid primary key default gen_random_uuid(),
  -- Stored trimmed and in capitals so the same licence can't be entered twice.
  licence_number text not null unique
    check (licence_number = upper(btrim(licence_number)) and char_length(licence_number) between 3 and 40),
  name text not null check (char_length(name) between 2 and 80),
  gender text check (gender is null or gender in ('woman', 'man', 'other')),
  -- The guide's own account, once they have one.
  profile_id uuid unique references public.profiles (id) on delete set null,
  licence_status text not null default 'pending' check (licence_status in ('pending', 'verified', 'rejected')),
  checked_by uuid references public.profiles (id),
  checked_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.guides enable row level security;
create policy "guides are public" on public.guides for select using (true);

create table public.guide_contacts (
  guide_id uuid primary key references public.guides (id) on delete cascade,
  phone text not null default '' check (char_length(phone) <= 30)
);

alter table public.guide_contacts enable row level security;

-- ---------------------------------------------------------------------------
-- guide slot: 'filled' joins 'open' and 'none'. The old free-text guide field
-- (arranged / sharing / none / undecided) is replaced by the model below.
-- ---------------------------------------------------------------------------

alter table public.events drop column guide;  -- also drops events_guide_slot_matches
alter table public.events drop constraint events_guide_slot_check;
alter table public.events add constraint events_guide_slot_check
  check (guide_slot in ('open', 'none', 'filled'));

-- ---------------------------------------------------------------------------
-- offers and assignments
-- ---------------------------------------------------------------------------

create table public.guide_offers (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  guide_id uuid not null references public.guides (id) on delete cascade,
  -- 'invite': the host asked the guide. 'offer': the guide asked the host.
  direction text not null check (direction in ('invite', 'offer')),
  rate_usd integer check (rate_usd between 0 and 20000),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'withdrawn', 'lapsed')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create unique index guide_offers_one_open on public.guide_offers (event_id, guide_id) where status = 'open';
create index guide_offers_guide_idx on public.guide_offers (guide_id, status);

create table public.guide_assignments (
  -- One guide per event.
  event_id text primary key references public.events (id) on delete cascade,
  guide_id uuid not null references public.guides (id) on delete cascade,
  -- The whole guide fee for the trek, agreed between host and guide.
  rate_usd integer check (rate_usd between 0 and 20000),
  attendance text check (attendance is null or attendance in ('completed', 'no_show')),
  created_at timestamptz not null default now()
);

create index guide_assignments_guide_idx on public.guide_assignments (guide_id);

alter table public.guide_offers enable row level security;
alter table public.guide_assignments enable row level security;

-- The guide's own linked account.
create function public.my_guide_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from guides where profile_id = auth.uid();
$$;

create policy "assignments are public" on public.guide_assignments for select using (true);

-- Offers are seen by the event's host, the guide, and staff.
create policy "see own offers" on public.guide_offers for select
  using (public.is_host(event_id) or guide_id = public.my_guide_id() or public.is_staff());

-- A guide's phone: the guide, hosts of events the guide is assigned to, and staff.
create policy "see guide phone" on public.guide_contacts for select
  using (
    public.is_staff()
    or guide_id = public.my_guide_id()
    or exists (
      select 1 from guide_assignments a join events e on e.id = a.event_id
      where a.guide_id = guide_contacts.guide_id and e.host_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- group size, now counting an assigned guide
-- ---------------------------------------------------------------------------

-- Is the event's host also its guide?
create function public.host_is_guide(p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from guide_assignments a
    join guides g on g.id = a.guide_id
    join events e on e.id = a.event_id
    where a.event_id = p_event and g.profile_id = e.host_id
  );
$$;

-- The place the guide takes: none when there is no guide or the host guides.
create function public.guide_place(p_slot text, p_event text) returns int
language sql stable security definer set search_path = public as $$
  select case
    when p_slot = 'none' then 0
    when p_slot = 'filled' and host_is_guide(p_event) then 0
    else 1
  end;
$$;

create or replace function public.group_count(p_event text) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from memberships where event_id = p_event and status = 'going')
       + (select guide_place(guide_slot, id) from events where id = p_event);
$$;

-- Group size can't drop below the people already in. 'filled' is set only by
-- the guide functions and triggers, which turn on vailo.guide_internal.
create or replace function public.check_group_fits() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  going int;
  needed int;
  place int;
begin
  if new.guide_slot is distinct from old.guide_slot
     and 'filled' in (new.guide_slot, old.guide_slot)
     and coalesce(current_setting('vailo.guide_internal', true), '') <> 'on' then
    raise exception 'Remove the guide first.';
  end if;
  if new.capacity is null then return new; end if;
  select count(*) into going from memberships where event_id = new.id and status = 'going';
  place := guide_place(new.guide_slot, new.id);
  needed := going + place;
  if new.capacity < needed then
    raise exception 'The group already holds % people%. Group size can''t be less than that.',
      needed, case when place = 1 then ', counting the guide' else '' end;
  end if;
  return new;
end $$;

-- Keep the slot in step with the assignment, whoever writes it (functions, seed).
create function public.sync_guide_slot() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  perform set_config('vailo.guide_internal', 'on', true);
  if tg_op = 'INSERT' then
    update events set guide_slot = 'filled' where id = new.event_id;
  else
    select * into e from events where id = old.event_id;
    if found then
      -- Back to holding a place, unless the group has no room for one (a host
      -- who guided their own trek and filled every place). Then: no guide.
      if e.capacity is null
         or e.capacity >= (select count(*) from memberships where event_id = e.id and status = 'going') + 1 then
        update events set guide_slot = 'open' where id = e.id;
      else
        update events set guide_slot = 'none' where id = e.id;
      end if;
    end if;
  end if;
  perform set_config('vailo.guide_internal', 'off', true);
  return null;
end $$;

create trigger guide_assignments_sync after insert or delete on public.guide_assignments
  for each row execute function public.sync_guide_slot();

-- A new event starts with a place held or no guide; it is filled only by an assignment.
create function public.new_event_slot() returns trigger
language plpgsql as $$
begin
  if new.guide_slot = 'filled' then raise exception 'A new trek starts without a guide. Invite one after posting.'; end if;
  return new;
end $$;

create trigger events_new_slot before insert on public.events
  for each row execute function public.new_event_slot();

-- ---------------------------------------------------------------------------
-- group chat: people going, and the verified guide with an account
-- ---------------------------------------------------------------------------

create function public.is_event_guide(p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and g.profile_id = auth.uid() and g.licence_status = 'verified'
  );
$$;

drop policy "read messages" on public.messages;
drop policy "send messages" on public.messages;

create policy "read messages" on public.messages for select
  using (channel = 'public' or public.is_going(event_id) or public.is_event_guide(event_id));
create policy "send messages" on public.messages for insert
  with check (
    auth.uid() = user_id
    and (channel = 'public' or public.is_going(event_id) or public.is_event_guide(event_id))
  );

-- ---------------------------------------------------------------------------
-- registering as a guide
-- ---------------------------------------------------------------------------

-- Links the signed-in person to a guide record. If the licence is already on
-- file (a host entered it) and nobody has claimed it, the person takes it over
-- with its history. Returns the guide id.
create function public.register_as_guide(p_licence text, p_name text, p_phone text default '', p_gender text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  lic text := upper(btrim(coalesce(p_licence, '')));
  g guides%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(lic) < 3 then raise exception 'Enter your licence number.'; end if;
  if exists (select 1 from guides where profile_id = auth.uid()) then
    raise exception 'Your account already has a guide licence.';
  end if;

  select * into g from guides where licence_number = lic for update;
  if found then
    if g.profile_id is not null then
      raise exception 'Another account already uses this licence number. Contact us if it is yours.';
    end if;
    update guides set profile_id = auth.uid(), gender = coalesce(p_gender, gender) where id = g.id;
  else
    insert into guides (licence_number, name, gender, profile_id, created_by)
    values (lic, btrim(p_name), p_gender, auth.uid(), auth.uid())
    returning * into g;
  end if;

  if coalesce(btrim(p_phone), '') <> '' then
    insert into guide_contacts (guide_id, phone) values (g.id, btrim(p_phone))
    on conflict (guide_id) do update set phone = excluded.phone;
  end if;
  return g.id;
end $$;

-- ---------------------------------------------------------------------------
-- offers
-- ---------------------------------------------------------------------------

-- Shared checks before anyone can fill an event's guide slot.
create function public.guide_slot_open(e events) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if e.guide_slot = 'filled' then raise exception 'This trek already has a guide'; end if;
  if e.guide_slot = 'none' then raise exception 'The host chose no guide for this trek'; end if;
end $$;

-- A guide in the group as a trekker would be counted twice.
create function public.guide_not_member(p_event text, p_guide uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if exists (
    select 1 from guides g join memberships m on m.user_id = g.profile_id
    where g.id = p_guide and m.event_id = p_event and m.status = 'going'
  ) and not exists (
    select 1 from guides g join events e on e.host_id = g.profile_id where g.id = p_guide and e.id = p_event
  ) then
    raise exception 'This guide is already in the group as a trekker. They need to leave the group first.';
  end if;
end $$;

-- Creates the assignment and closes the other open offers. Called by the
-- functions below once their own checks pass.
create function public.assign_guide(p_event text, p_guide uuid, p_rate integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into guide_assignments (event_id, guide_id, rate_usd) values (p_event, p_guide, p_rate);
  update guide_offers set status = 'lapsed', decided_at = now()
  where event_id = p_event and status = 'open';
end $$;

-- The host invites a guide by licence number. A guide without an account is
-- attached straight away (the host vouches, staff check the licence). A guide
-- with an account gets an invite to accept. Returns 'assigned' or 'invited'.
create function public.invite_guide(
  p_event text, p_licence text, p_name text default '', p_phone text default '', p_rate integer default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  lic text := upper(btrim(coalesce(p_licence, '')));
  g guides%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  perform guide_slot_open(e);
  if char_length(lic) < 3 then raise exception 'Enter the guide''s licence number.'; end if;

  select * into g from guides where licence_number = lic;
  if not found then
    if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Enter the guide''s name.'; end if;
    insert into guides (licence_number, name, created_by) values (lic, btrim(p_name), auth.uid())
    returning * into g;
  end if;
  if g.licence_status = 'rejected' then
    raise exception 'We could not confirm this licence. Pick another guide.';
  end if;
  if g.profile_id = e.host_id then
    raise exception 'That is your own licence. Use "Guide it yourself" instead.';
  end if;
  perform guide_not_member(p_event, g.id);

  -- A phone the host typed is kept only for guides without an account; guides
  -- with an account manage their own.
  if g.profile_id is null and coalesce(btrim(p_phone), '') <> '' then
    insert into guide_contacts (guide_id, phone) values (g.id, btrim(p_phone))
    on conflict (guide_id) do update set phone = excluded.phone;
  end if;

  if g.profile_id is null then
    insert into guide_offers (event_id, guide_id, direction, rate_usd, status, created_by, decided_at)
    values (p_event, g.id, 'invite', p_rate, 'accepted', auth.uid(), now());
    perform assign_guide(p_event, g.id, p_rate);
    return 'assigned';
  end if;

  if exists (select 1 from guide_offers where event_id = p_event and guide_id = g.id and status = 'open') then
    raise exception 'There is already an open offer between you and this guide.';
  end if;
  insert into guide_offers (event_id, guide_id, direction, rate_usd, created_by)
  values (p_event, g.id, 'invite', p_rate, auth.uid());
  return 'invited';
end $$;

-- A signed-up guide offers to guide an event.
create function public.offer_to_guide(p_event text, p_rate integer default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  g guides%rowtype;
  new_id bigint;
begin
  select * into g from guides where profile_id = auth.uid();
  if not found then raise exception 'Add your guide licence to your profile first.'; end if;
  if g.licence_status = 'rejected' then raise exception 'We could not confirm your licence.'; end if;

  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id = auth.uid() then raise exception 'You are hosting this trek. Use "Guide it yourself" instead.'; end if;
  perform guide_slot_open(e);
  perform guide_not_member(p_event, g.id);
  if exists (select 1 from guide_offers where event_id = p_event and guide_id = g.id and status = 'open') then
    raise exception 'There is already an open offer between you and this host.';
  end if;

  insert into guide_offers (event_id, guide_id, direction, rate_usd, created_by)
  values (p_event, g.id, 'offer', p_rate, auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- The other side answers: the guide answers an invite, the host answers an offer.
create function public.respond_to_guide_offer(p_offer bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  o guide_offers%rowtype;
  e events%rowtype;
  g guides%rowtype;
begin
  select * into o from guide_offers where id = p_offer;
  if not found then raise exception 'Offer not found'; end if;
  select * into e from events where id = o.event_id for update;
  select * into g from guides where id = o.guide_id;

  if o.direction = 'invite' and g.profile_id is distinct from auth.uid() then
    raise exception 'Only the guide can answer this invite';
  end if;
  if o.direction = 'offer' and e.host_id <> auth.uid() then
    raise exception 'Only the host can answer this offer';
  end if;
  if o.status <> 'open' then raise exception 'This offer was already answered'; end if;

  if not p_accept then
    update guide_offers set status = 'declined', decided_at = now() where id = p_offer;
    return;
  end if;

  perform guide_slot_open(e);
  if g.licence_status = 'rejected' then raise exception 'We could not confirm this guide''s licence.'; end if;
  perform guide_not_member(e.id, g.id);

  update guide_offers set status = 'accepted', decided_at = now() where id = p_offer;
  perform assign_guide(e.id, g.id, o.rate_usd);
end $$;

-- Whoever made an offer can take it back while it is open.
create function public.withdraw_guide_offer(p_offer bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  o guide_offers%rowtype;
begin
  select * into o from guide_offers where id = p_offer;
  if not found then raise exception 'Offer not found'; end if;
  if not (
    (o.direction = 'invite' and is_host(o.event_id))
    or (o.direction = 'offer' and o.guide_id = my_guide_id())
  ) then
    raise exception 'Only the person who made this offer can withdraw it';
  end if;
  if o.status <> 'open' then raise exception 'This offer was already answered'; end if;
  update guide_offers set status = 'withdrawn', decided_at = now() where id = p_offer;
end $$;

-- A host with a verified licence guides their own trek. They count once.
create function public.guide_my_event(p_event text, p_rate integer default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  g guides%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  select * into g from guides where profile_id = auth.uid();
  if not found or g.licence_status <> 'verified' then
    raise exception 'Your guide licence needs to be checked before you can guide your own trek.';
  end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if e.guide_slot = 'filled' then raise exception 'This trek already has a guide'; end if;
  perform assign_guide(p_event, g.id, p_rate);
end $$;

-- The host removes the guide, or the guide steps down.
create function public.remove_guide(p_event text) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  a guide_assignments%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  select * into a from guide_assignments where event_id = p_event;
  if not found then raise exception 'This trek has no guide'; end if;
  if not (e.host_id = auth.uid() or a.guide_id = my_guide_id()) then
    raise exception 'Only the host or the guide can do this';
  end if;
  -- A host who guided their own trek freed a place. Taking it back must fit.
  if host_is_guide(p_event) and e.capacity is not null
     and e.capacity < (select count(*) from memberships where event_id = p_event and status = 'going') + 1 then
    raise exception 'The group is full. Make it bigger first, so there is room for another guide.';
  end if;
  delete from guide_assignments where event_id = p_event;
end $$;

-- ---------------------------------------------------------------------------
-- staff: licence checks
-- ---------------------------------------------------------------------------

create function public.review_guide_licence(p_guide uuid, p_approve boolean, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare
  g guides%rowtype;
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  select * into g from guides where id = p_guide for update;
  if not found then raise exception 'Guide not found'; end if;

  update guides
  set licence_status = case when p_approve then 'verified' else 'rejected' end,
      checked_by = auth.uid(), checked_at = now()
  where id = p_guide;

  if not p_approve then
    -- Off every trek that hasn't finished, and no more open offers.
    delete from guide_assignments a using events e
    where a.event_id = e.id and a.guide_id = p_guide and e.end_date >= current_date;
    update guide_offers set status = 'lapsed', decided_at = now()
    where guide_id = p_guide and status = 'open';
  end if;

  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), case when p_approve then 'licence_verified' else 'licence_rejected' end,
          'guide', p_guide::text, left(coalesce(p_note, ''), 1000));
end $$;

-- ---------------------------------------------------------------------------
-- joining: an assigned guide can't also join as a trekker
-- ---------------------------------------------------------------------------

create or replace function public.join_event(p_event text, p_note text default '')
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
  if exists (select 1 from guide_assignments a join guides g on g.id = a.guide_id
             where a.event_id = p_event and g.profile_id = auth.uid()) then
    raise exception 'You are the guide on this trek';
  end if;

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

-- ---------------------------------------------------------------------------
-- inbox: the guide's events too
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
         lm.body, lp.name, coalesce(lm.created_at, g.joined_at)
  from (
    select event_id, created_at as joined_at from memberships
    where user_id = auth.uid() and status = 'going'
    union
    select a.event_id, a.created_at from guide_assignments a join guides gd on gd.id = a.guide_id
    where gd.profile_id = auth.uid() and gd.licence_status = 'verified'
  ) g
  join events e on e.id = g.event_id
  left join lateral (
    select body, user_id, created_at from messages
    where event_id = e.id and channel = 'group'
    order by created_at desc limit 1
  ) lm on true
  left join profiles lp on lp.id = lm.user_id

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
-- grants and realtime
-- ---------------------------------------------------------------------------

grant select on public.guides, public.guide_assignments to anon, authenticated;
grant select on public.guide_offers, public.guide_contacts, public.staff_actions to authenticated;

revoke execute on function public.sync_guide_slot() from anon, authenticated, public;
revoke execute on function public.assign_guide(text, uuid, integer) from anon, authenticated, public;
revoke execute on function public.guide_slot_open(public.events) from anon, authenticated, public;
revoke execute on function public.guide_not_member(text, uuid) from anon, authenticated, public;

revoke execute on function public.register_as_guide(text, text, text, text) from anon, public;
revoke execute on function public.invite_guide(text, text, text, text, integer) from anon, public;
revoke execute on function public.offer_to_guide(text, integer) from anon, public;
revoke execute on function public.respond_to_guide_offer(bigint, boolean) from anon, public;
revoke execute on function public.withdraw_guide_offer(bigint) from anon, public;
revoke execute on function public.guide_my_event(text, integer) from anon, public;
revoke execute on function public.remove_guide(text) from anon, public;
revoke execute on function public.review_guide_licence(uuid, boolean, text) from anon, public;

grant execute on function public.register_as_guide(text, text, text, text) to authenticated;
grant execute on function public.invite_guide(text, text, text, text, integer) to authenticated;
grant execute on function public.offer_to_guide(text, integer) to authenticated;
grant execute on function public.respond_to_guide_offer(bigint, boolean) to authenticated;
grant execute on function public.withdraw_guide_offer(bigint) to authenticated;
grant execute on function public.guide_my_event(text, integer) to authenticated;
grant execute on function public.remove_guide(text) to authenticated;
grant execute on function public.review_guide_licence(uuid, boolean, text) to authenticated;
grant execute on function public.is_staff() to anon, authenticated;
grant execute on function public.my_guide_id() to anon, authenticated;
grant execute on function public.host_is_guide(text) to anon, authenticated;
grant execute on function public.guide_place(text, text) to anon, authenticated;
grant execute on function public.is_event_guide(text) to anon, authenticated;

alter publication supabase_realtime add table public.guide_offers;
alter publication supabase_realtime add table public.guide_assignments;
