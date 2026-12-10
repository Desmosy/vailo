-- Feature pack, slice 4: Follow.
--
-- One person choosing to see another's Posts in their Following feed and hear
-- when they host a new Event. One-way, with no approval. Anyone with a profile
-- can be followed; a Guide only once their licence record is linked to an
-- account (they then have a profile). Signed-in people can see who follows
-- whom. A block either way removes any Follow between the two people, and
-- stops a new one.

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index follows_followee on public.follows (followee_id);

alter table public.follows enable row level security;

create policy "signed-in people see follows" on public.follows for select to authenticated using (true);
create policy "follow as yourself" on public.follows for insert to authenticated
  -- blocked_with() sees blocks either way; a plain query on blocks only sees your own.
  with check (follower_id = auth.uid() and not public.blocked_with(followee_id));
create policy "unfollow as yourself" on public.follows for delete to authenticated using (follower_id = auth.uid());

revoke all on public.follows from anon, authenticated;
grant select, insert, delete on public.follows to authenticated;

-- A block removes any Follow between the two people.
create function public.block_unfollows() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  return null;
end $$;

create trigger blocks_unfollow after insert on public.blocks
  for each row execute function public.block_unfollows();

-- Follower and following counts for a profile.
create function public.follow_counts(p_user uuid) returns table (followers int, following int)
language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from follows where followee_id = p_user),
    (select count(*)::int from follows where follower_id = p_user);
$$;
revoke execute on function public.follow_counts(uuid) from anon, public;
grant execute on function public.follow_counts(uuid) to authenticated;

-- "Someone you follow is hosting": only followers who could ask to join hear
-- about it. Not banned or blocked from joining, not blocked either way by the
-- Host, and for a Women-only Event, only women. Rows written with no
-- signed-in user (seed data, our own scripts) are skipped.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent', 'guide_changed', 'removed',
  'cancelled', 'member_left', 'place_free', 'request_new', 'request_approved', 'request_declined',
  'attendance_due', 'review_due', 'review_received', 'strike', 'sanction', 'appeal_decided',
  'sanction_lifted', 'medical_released', 'id_reviewed', 'invited', 'followed_hosts']));

create function public.notify_followers_of_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or new.status <> 'open' then return null; end if;
  insert into notifications (user_id, kind, event_id, title, body)
  select f.follower_id, 'followed_hosts', new.id,
         left(first_name(new.host_id) || ' is hosting ' || new.title, 200),
         left(day_range(new.start_date, new.end_date) || '. Ask to join if you would like to come.', 1000)
  from follows f
  left join profile_private pp on pp.id = f.follower_id
  where f.followee_id = new.host_id
    and standing(f.follower_id) = 'ok'
    and (not new.women_only or pp.gender = 'woman')
    and not exists (
      select 1 from blocks b
      where (b.blocker_id = f.follower_id and b.blocked_id = new.host_id)
         or (b.blocker_id = new.host_id and b.blocked_id = f.follower_id)
    );
  return null;
end $$;

create trigger events_notify_followers after insert on public.events
  for each row execute function public.notify_followers_of_event();
