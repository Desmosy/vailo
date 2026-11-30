-- Sathi: find people to trek with in Nepal.
-- Tables: profiles, treks, memberships, messages, direct_messages, reports.
-- All writes that need rules (joining, approving) go through functions so the
-- rules live in one place and can't be skipped by a client.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 60),
  country text check (country is null or char_length(country) = 2),
  bio text not null default '' check (char_length(bio) <= 400),
  experience text not null default 'some' check (experience in ('first', 'some', 'seasoned')),
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are public" on public.profiles for select using (true);
create policy "edit own profile" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, country)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    nullif(new.raw_user_meta_data ->> 'country', '')
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- treks
-- ---------------------------------------------------------------------------
create table public.treks (
  id text primary key default substr(md5(gen_random_uuid()::text), 1, 8),
  host_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 90),
  region text not null check (region in
    ('everest', 'annapurna', 'langtang', 'manaslu', 'mustang', 'kathmandu', 'other')),
  start_point text not null check (char_length(start_point) between 2 and 80),
  start_date date not null,
  end_date date not null,
  flexible_dates boolean not null default false,
  difficulty text not null check (difficulty in ('easy', 'moderate', 'hard', 'strenuous')),
  max_altitude_m integer check (max_altitude_m between 0 and 8849),
  capacity integer check (capacity between 2 and 30),
  approval_required boolean not null default true,
  guide text not null default 'undecided'
    check (guide in ('arranged', 'sharing', 'none', 'undecided')),
  budget_usd integer check (budget_usd between 0 and 20000),
  description text not null default '' check (char_length(description) <= 4000),
  cover_url text,
  cover_seed integer not null default floor(random() * 100000)::int,
  status text not null default 'open' check (status in ('open', 'cancelled')),
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create index treks_start_date_idx on public.treks (start_date);
create index treks_host_idx on public.treks (host_id);

alter table public.treks enable row level security;

create policy "treks are public" on public.treks for select using (true);
create policy "host creates trek" on public.treks for insert
  with check (auth.uid() = host_id);
create policy "host edits trek" on public.treks for update
  using (auth.uid() = host_id) with check (auth.uid() = host_id);
create policy "host deletes trek" on public.treks for delete using (auth.uid() = host_id);

-- ---------------------------------------------------------------------------
-- memberships
-- ---------------------------------------------------------------------------
create table public.memberships (
  trek_id text not null references public.treks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('pending', 'going', 'declined')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (trek_id, user_id)
);

create index memberships_user_idx on public.memberships (user_id);

alter table public.memberships enable row level security;

create function public.is_host(p_trek text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from treks where id = p_trek and host_id = auth.uid());
$$;

create function public.is_going(p_trek text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships
    where trek_id = p_trek and user_id = auth.uid() and status = 'going'
  );
$$;

-- Everyone can see who is going. Requests are only visible to the person who
-- sent them and to the host.
create policy "see members" on public.memberships for select
  using (status = 'going' or user_id = auth.uid() or public.is_host(trek_id));

-- No insert/update/delete policies on purpose: use the functions below.

create function public.add_host_membership() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into memberships (trek_id, user_id, status) values (new.id, new.host_id, 'going');
  return new;
end $$;

create trigger on_trek_created after insert on public.treks
  for each row execute function public.add_host_membership();

create function public.join_trek(p_trek text, p_note text default '')
returns text
language plpgsql security definer set search_path = public as $$
declare
  t treks%rowtype;
  existing text;
  going_count int;
  new_status text;
begin
  if auth.uid() is null then raise exception 'Sign in to join a trek'; end if;

  select * into t from treks where id = p_trek for update;
  if not found then raise exception 'Trek not found'; end if;
  if t.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if t.end_date < current_date then raise exception 'This trek has already finished'; end if;

  select status into existing from memberships where trek_id = p_trek and user_id = auth.uid();
  if existing in ('going', 'pending') then return existing; end if;
  if existing = 'declined' then raise exception 'The host declined this request'; end if;

  select count(*) into going_count from memberships where trek_id = p_trek and status = 'going';
  if t.capacity is not null and going_count >= t.capacity then
    raise exception 'This group is full';
  end if;

  new_status := case when t.approval_required then 'pending' else 'going' end;
  insert into memberships (trek_id, user_id, status, note)
  values (p_trek, auth.uid(), new_status, left(coalesce(p_note, ''), 500));
  return new_status;
end $$;

create function public.respond_to_request(p_trek text, p_user uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  t treks%rowtype;
  going_count int;
begin
  select * into t from treks where id = p_trek for update;
  if not found or t.host_id <> auth.uid() then
    raise exception 'Only the host can do this';
  end if;
  if p_user = t.host_id then raise exception 'The host is always in the group'; end if;

  if p_approve then
    select count(*) into going_count from memberships where trek_id = p_trek and status = 'going';
    if t.capacity is not null and going_count >= t.capacity then
      raise exception 'This group is full';
    end if;
    update memberships set status = 'going' where trek_id = p_trek and user_id = p_user;
  else
    update memberships set status = 'declined' where trek_id = p_trek and user_id = p_user;
  end if;
end $$;

create function public.leave_trek(p_trek text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.is_host(p_trek) then
    raise exception 'Hosts cannot leave their own trek. Cancel it instead.';
  end if;
  delete from memberships
  where trek_id = p_trek and user_id = auth.uid() and status in ('going', 'pending');
end $$;

-- ---------------------------------------------------------------------------
-- messages: one table for both the public questions on a trek page
-- (channel = 'public') and the private group chat (channel = 'group').
-- ---------------------------------------------------------------------------
create table public.messages (
  id bigint generated always as identity primary key,
  trek_id text not null references public.treks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('public', 'group')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index messages_trek_idx on public.messages (trek_id, channel, created_at);

alter table public.messages enable row level security;

create policy "read messages" on public.messages for select
  using (channel = 'public' or public.is_going(trek_id));
create policy "send messages" on public.messages for insert
  with check (
    auth.uid() = user_id
    and (channel = 'public' or public.is_going(trek_id))
  );
create policy "delete own messages" on public.messages for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- direct messages between two people
-- ---------------------------------------------------------------------------
create table public.direct_messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create index dm_pair_idx on public.direct_messages
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at);

alter table public.direct_messages enable row level security;

create policy "read own dms" on public.direct_messages for select
  using (auth.uid() in (sender_id, recipient_id));
create policy "send dms" on public.direct_messages for insert
  with check (auth.uid() = sender_id);

-- ---------------------------------------------------------------------------
-- inbox: every conversation the signed-in user is part of, newest first
-- ---------------------------------------------------------------------------
create function public.my_inbox()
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
  select 'trek', t.id, t.title, t.region, t.cover_seed, t.cover_url, null::text,
         lm.body, lp.name, coalesce(lm.created_at, m.created_at)
  from memberships m
  join treks t on t.id = m.trek_id
  left join lateral (
    select body, user_id, created_at from messages
    where trek_id = t.id and channel = 'group'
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
-- reports (app stores require a way to flag user content)
-- ---------------------------------------------------------------------------
create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('trek', 'user', 'message')),
  target_id text not null,
  reason text not null check (char_length(reason) between 3 and 1000),
  created_at timestamptz not null default now()
);

alter table public.reports enable row level security;
create policy "file a report" on public.reports for insert with check (auth.uid() = reporter_id);

-- ---------------------------------------------------------------------------
-- grants, realtime, storage
-- ---------------------------------------------------------------------------
revoke execute on function public.join_trek(text, text) from anon;
revoke execute on function public.respond_to_request(text, uuid, boolean) from anon;
revoke execute on function public.leave_trek(text) from anon;
revoke execute on function public.my_inbox() from anon;

alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.direct_messages;
alter publication supabase_realtime add table public.memberships;

create policy "public read images" on storage.objects for select
  using (bucket_id in ('covers', 'avatars'));
create policy "upload own images" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('covers', 'avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "replace own images" on storage.objects for update to authenticated
  using (
    bucket_id in ('covers', 'avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Table privileges. Row level security above still decides which rows.
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.treks, public.memberships, public.messages to anon;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.treks to authenticated;
grant select on public.memberships to authenticated;
grant select, insert, delete on public.messages to authenticated;
grant select, insert on public.direct_messages to authenticated;
grant insert on public.reports to authenticated;
grant execute on function public.join_trek(text, text) to authenticated;
grant execute on function public.respond_to_request(text, uuid, boolean) to authenticated;
grant execute on function public.leave_trek(text) to authenticated;
grant execute on function public.my_inbox() to authenticated;
grant execute on function public.is_host(text) to anon, authenticated;
grant execute on function public.is_going(text) to anon, authenticated;
