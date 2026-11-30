-- Who can join (slice 4).
--
--   * Experience: three onboarding answers (highest altitude, multi-day treks,
--     fitness). The Experience level (new / some / seasoned) is worked out from
--     the first two; fitness is shown but doesn't count.
--   * Minimum level on events, checked when someone asks to join. Raising it
--     later only affects new requests.
--   * Private profile details in profile_private: gender, Local or Visitor, and
--     the Emergency Contact. Only the person and staff can read them.
--   * Women-only events: only a woman can host one, and only women can ask to
--     join, plus non-binary people the host sends an invite link to. A
--     women-only event can also ask for a female guide.
--   * An Emergency Contact is required before asking to join.
--   * Verified: phone and ID checked. Needed to ask to join, host, post,
--     comment, like and send direct messages. Only the system sets it.
--
-- LOCAL DEVELOPMENT ONLY: no verification provider is chosen yet, so new
-- accounts are marked verified when public.dev_settings has
-- ('auto_verify', 'on'). Only supabase/seed.sql inserts that row, and seed.sql
-- runs only on local `supabase db reset`. A hosted project set up with
-- `supabase db push` has an empty dev_settings table, so nobody is
-- auto-verified there. Never run seed.sql against a hosted project.

-- ---------------------------------------------------------------------------
-- experience
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column max_altitude_m integer check (max_altitude_m is null or max_altitude_m between 0 and 8849),
  add column multiday_treks integer not null default 0 check (multiday_treks between 0 and 500),
  add column fitness smallint check (fitness is null or fitness between 1 and 5),
  add column phone_verified_at timestamptz,
  add column id_verified_at timestamptz;

-- Carry the old single answer over as a number of treks.
update public.profiles set multiday_treks = case experience
  when 'seasoned' then 4
  when 'some' then 2
  else 0
end;

alter table public.profiles drop column experience;

-- New: no multi-day trek yet. Some: 1 to 3, or been above 3,000 m.
-- Seasoned: 4 or more, or been above 5,000 m.
alter table public.profiles add column experience text generated always as (
  case
    when multiday_treks >= 4 or coalesce(max_altitude_m, 0) >= 5000 then 'seasoned'
    when multiday_treks >= 1 or coalesce(max_altitude_m, 0) >= 3000 then 'some'
    else 'new'
  end
) stored;

create function public.level_rank(p_level text) returns int
language sql immutable as $$
  select case p_level when 'seasoned' then 2 when 'some' then 1 else 0 end;
$$;

create function public.level_label(p_level text) returns text
language sql immutable as $$
  select case p_level when 'seasoned' then 'Seasoned' when 'some' then 'Some' else 'New' end;
$$;

-- People edit their own answers, never the verified dates or the staff flag.
revoke update on public.profiles from authenticated;
grant update (name, country, bio, avatar_url, max_altitude_m, multiday_treks, fitness)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- verified
-- ---------------------------------------------------------------------------

create function public.is_verified() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select phone_verified_at is not null and id_verified_at is not null from profiles where id = auth.uid()),
    false
  );
$$;

-- Blocks a write by a signed-in person who isn't verified. Writes made without
-- a signed-in person (the seed, staff tools in SQL) are not affected.
create function public.require_verified() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_verified() then
    raise exception 'Verify your phone and ID to do this.';
  end if;
  return new;
end $$;

create trigger posts_require_verified before insert on public.posts
  for each row execute function public.require_verified();
create trigger post_comments_require_verified before insert on public.post_comments
  for each row execute function public.require_verified();
create trigger post_likes_require_verified before insert on public.post_likes
  for each row execute function public.require_verified();
create trigger direct_messages_require_verified before insert on public.direct_messages
  for each row execute function public.require_verified();

-- LOCAL DEVELOPMENT ONLY (see the top of this file).
create table public.dev_settings (
  key text primary key,
  value text not null
);
alter table public.dev_settings enable row level security;
revoke all on public.dev_settings from anon, authenticated, public;

create function public.auto_verify_in_dev() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from dev_settings where key = 'auto_verify' and value = 'on') then
    new.phone_verified_at := coalesce(new.phone_verified_at, now());
    new.id_verified_at := coalesce(new.id_verified_at, now());
  end if;
  return new;
end $$;

create trigger profiles_auto_verify_dev before insert on public.profiles
  for each row execute function public.auto_verify_in_dev();

-- ---------------------------------------------------------------------------
-- private profile details
-- ---------------------------------------------------------------------------

create table public.profile_private (
  id uuid primary key references public.profiles (id) on delete cascade,
  gender text check (gender is null or gender in ('woman', 'man', 'non_binary', 'prefer_not_to_say')),
  -- Local: a Nepali citizen. Self-declared for now; later taken from the ID they verify with.
  is_local boolean,
  emergency_name text not null default '' check (char_length(emergency_name) <= 80),
  emergency_relationship text not null default '' check (char_length(emergency_relationship) <= 40),
  emergency_email text not null default '' check (char_length(emergency_email) <= 120),
  emergency_phone text not null default '' check (char_length(emergency_phone) <= 30),
  updated_at timestamptz not null default now()
);

alter table public.profile_private enable row level security;

create policy "see own private details" on public.profile_private for select
  using (id = auth.uid() or public.is_staff());
create policy "add own private details" on public.profile_private for insert
  with check (id = auth.uid());
create policy "edit own private details" on public.profile_private for update
  using (id = auth.uid()) with check (id = auth.uid());

revoke all on public.profile_private from anon, public;
grant select, insert, update on public.profile_private to authenticated;

insert into public.profile_private (id) select id from public.profiles on conflict do nothing;

create function public.add_profile_private() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profile_private (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger profiles_add_private after insert on public.profiles
  for each row execute function public.add_profile_private();

create function public.has_emergency_contact() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select btrim(emergency_name) <> '' and (btrim(emergency_phone) <> '' or btrim(emergency_email) <> '')
    from profile_private where id = auth.uid()
  ), false);
$$;

-- ---------------------------------------------------------------------------
-- events: minimum level, women-only, female guide
-- ---------------------------------------------------------------------------

alter table public.events
  add column min_level text not null default 'new' check (min_level in ('new', 'some', 'seasoned')),
  add column women_only boolean not null default false,
  add column female_guide_only boolean not null default false,
  add constraint events_female_guide_needs_women_only check (not female_guide_only or women_only);

create function public.check_event_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null and not is_verified() then
    raise exception 'Verify your phone and ID to host a trek.';
  end if;

  if new.women_only and (tg_op = 'INSERT' or not old.women_only or new.host_id <> old.host_id) then
    if coalesce((select gender from profile_private where id = new.host_id), '') <> 'woman' then
      raise exception 'Only a woman can host a women-only trek.';
    end if;
  end if;

  if new.female_guide_only and (tg_op = 'INSERT' or not old.female_guide_only) then
    if exists (
      select 1 from guide_assignments a join guides g on g.id = a.guide_id
      where a.event_id = new.id and coalesce(g.gender, '') <> 'woman'
    ) then
      raise exception 'The guide on this trek is not a woman. Remove the guide first.';
    end if;
  end if;
  return new;
end $$;

create trigger events_rules before insert or update on public.events
  for each row execute function public.check_event_rules();

-- A trek that asks for a female guide takes offers from, and assigns, only women.
create function public.check_female_guide() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from events where id = new.event_id and female_guide_only)
     and coalesce((select gender from guides where id = new.guide_id), '') <> 'woman' then
    raise exception 'This trek asks for a female guide.';
  end if;
  return new;
end $$;

create trigger guide_offers_female_guide before insert on public.guide_offers
  for each row execute function public.check_female_guide();
create trigger guide_assignments_female_guide before insert on public.guide_assignments
  for each row execute function public.check_female_guide();

-- ---------------------------------------------------------------------------
-- invite links for women-only events
-- ---------------------------------------------------------------------------

create table public.event_invites (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  event_id text not null references public.events (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create unique index event_invites_one_active on public.event_invites (event_id) where revoked_at is null;

alter table public.event_invites enable row level security;
create policy "host sees invites" on public.event_invites for select using (public.is_host(event_id));
revoke all on public.event_invites from anon, public;
grant select on public.event_invites to authenticated;

-- The host's invite link token for an event, made on first use.
create function public.event_invite_token(p_event text) returns text
language plpgsql security definer set search_path = public as $$
declare
  tok text;
begin
  if not is_host(p_event) then raise exception 'Only the host can do this'; end if;
  select token into tok from event_invites where event_id = p_event and revoked_at is null;
  if found then return tok; end if;
  insert into event_invites (event_id, created_by) values (p_event, auth.uid()) returning token into tok;
  return tok;
end $$;

-- Stops the current link working. The next call to event_invite_token makes a new one.
create function public.revoke_event_invite(p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_host(p_event) then raise exception 'Only the host can do this'; end if;
  update event_invites set revoked_at = now() where event_id = p_event and revoked_at is null;
end $$;

-- ---------------------------------------------------------------------------
-- joining: verified, emergency contact, minimum level, women-only
-- ---------------------------------------------------------------------------

drop function public.join_event(text, text);

create function public.join_event(p_event text, p_note text default '', p_invite text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  existing text;
  open_status text;
  pending_count int;
  new_status text;
  my_level text;
  my_gender text;
begin
  if auth.uid() is null then raise exception 'Sign in to join a trek'; end if;
  if not is_verified() then raise exception 'Verify your phone and ID to join a trek.'; end if;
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

  -- Who may ask. Checked only when asking, so a host raising the minimum level
  -- later never affects people already in or waiting.
  if not has_emergency_contact() then
    raise exception 'Add an emergency contact to your profile before you ask to join.';
  end if;

  select experience into my_level from profiles where id = auth.uid();
  if level_rank(my_level) < level_rank(e.min_level) then
    raise exception 'The host asks for at least "%" experience on this trek. Your profile says "%".',
      level_label(e.min_level), level_label(my_level);
  end if;

  if e.women_only then
    select gender into my_gender from profile_private where id = auth.uid();
    if my_gender is null then
      raise exception 'This trek is for women only. Add your gender to your profile first.';
    elsif my_gender = 'non_binary' then
      if p_invite is null or not exists (
        select 1 from event_invites where token = p_invite and event_id = p_event and revoked_at is null
      ) then
        raise exception 'This trek is for women only. Ask the host for an invite link.';
      end if;
    elsif my_gender <> 'woman' then
      raise exception 'This trek is for women only.';
    end if;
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
-- inviting a guide: the host can give a new guide's gender
-- ---------------------------------------------------------------------------

drop function public.invite_guide(text, text, text, text, integer);

create function public.invite_guide(
  p_event text, p_licence text, p_name text default '', p_phone text default '', p_rate integer default null,
  p_gender text default null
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
  if p_gender is not null and p_gender not in ('woman', 'man', 'other') then
    raise exception 'Unknown gender';
  end if;

  select * into g from guides where licence_number = lic;
  if not found then
    if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'Enter the guide''s name.'; end if;
    insert into guides (licence_number, name, gender, created_by) values (lic, btrim(p_name), p_gender, auth.uid())
    returning * into g;
  elsif g.gender is null and g.profile_id is null and p_gender is not null then
    -- A host can fill in a missing gender for a guide without an account.
    update guides set gender = p_gender where id = g.id returning * into g;
  end if;
  if g.licence_status = 'rejected' then
    raise exception 'We could not confirm this licence. Pick another guide.';
  end if;
  if g.profile_id = e.host_id then
    raise exception 'That is your own licence. Use "Guide it yourself" instead.';
  end if;
  perform guide_not_member(p_event, g.id);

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

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------

revoke execute on function public.require_verified() from anon, authenticated, public;
revoke execute on function public.auto_verify_in_dev() from anon, authenticated, public;
revoke execute on function public.add_profile_private() from anon, authenticated, public;
revoke execute on function public.check_event_rules() from anon, authenticated, public;
revoke execute on function public.check_female_guide() from anon, authenticated, public;

revoke execute on function public.join_event(text, text, text) from anon, public;
revoke execute on function public.invite_guide(text, text, text, text, integer, text) from anon, public;
revoke execute on function public.event_invite_token(text) from anon, public;
revoke execute on function public.revoke_event_invite(text) from anon, public;
revoke execute on function public.has_emergency_contact() from anon, public;

grant execute on function public.join_event(text, text, text) to authenticated;
grant execute on function public.invite_guide(text, text, text, text, integer, text) to authenticated;
grant execute on function public.event_invite_token(text) to authenticated;
grant execute on function public.revoke_event_invite(text) to authenticated;
grant execute on function public.has_emergency_contact() to authenticated;
grant execute on function public.is_verified() to anon, authenticated;
grant execute on function public.level_rank(text) to anon, authenticated;
grant execute on function public.level_label(text) to anon, authenticated;
