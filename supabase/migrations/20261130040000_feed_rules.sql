-- Feed rules: who can tag what, tagged photos on event pages, reports on
-- posts and comments, staff removal, blocking, and the queue staff work from.
--
--   * A post can be tagged only to an event its author was in: a membership
--     that got as far as going (going, needs_reconfirm, completed), or the
--     guide assignment through their linked guide record.
--   * Signed-out visitors can count an event's tagged posts but not see them.
--   * Reports cover posts and comments too, and carry a status staff set.
--   * Staff remove posts and comments softly. Removed content is hidden from
--     everyone except its author (who sees that the team removed it) and staff.
--   * Blocking hides each person's posts and comments from the other, both
--     ways, and stops direct messages both ways. The blocked person is not told.

-- ---------------------------------------------------------------------------
-- blocks
-- ---------------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;

-- Only the person who blocked sees the row. The blocked person is never told.
create policy "see own blocks" on public.blocks for select using (auth.uid() = blocker_id);
create policy "block someone" on public.blocks for insert with check (auth.uid() = blocker_id);
create policy "unblock someone" on public.blocks for delete using (auth.uid() = blocker_id);

-- True when either person has blocked the other. Security definer so it can see
-- blocks made against the signed-in person without revealing who made them.
create function public.blocked_with(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from blocks
    where (blocker_id = auth.uid() and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- soft removal by staff
-- ---------------------------------------------------------------------------

alter table public.posts
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles (id),
  add column removed_reason text check (removed_reason is null or char_length(removed_reason) <= 1000);

alter table public.post_comments
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles (id),
  add column removed_reason text check (removed_reason is null or char_length(removed_reason) <= 1000);

-- Feed pages are read newest first with a (created_at, id) cursor.
drop index if exists public.posts_created_idx;
create index posts_created_idx on public.posts (created_at desc, id desc);
create index posts_event_idx on public.posts (event_id, created_at desc) where event_id is not null;

-- The author of a post, for checks that must not depend on what the caller can see.
create function public.post_author(p_post bigint) returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from posts where id = p_post;
$$;

-- Reading: your own things always (removed ones carry removed_at so the app can
-- say so), staff everything, everyone else only what is not removed and not
-- from someone either side has blocked.
drop policy "members read posts" on public.posts;
create policy "members read posts" on public.posts for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_staff()
    or (removed_at is null and not public.blocked_with(user_id))
  );

drop policy "members read comments" on public.post_comments;
create policy "members read comments" on public.post_comments for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_staff()
    or (removed_at is null and not public.blocked_with(user_id))
  );

-- No commenting on, or liking, the post of someone either side has blocked.
drop policy "comment as yourself" on public.post_comments;
create policy "comment as yourself" on public.post_comments for insert to authenticated
  with check (auth.uid() = user_id and not public.blocked_with(public.post_author(post_id)));

drop policy "like as yourself" on public.post_likes;
create policy "like as yourself" on public.post_likes for insert to authenticated
  with check (auth.uid() = user_id and not public.blocked_with(public.post_author(post_id)));

-- No direct messages either way once someone has blocked.
drop policy "send dms" on public.direct_messages;
create policy "send dms" on public.direct_messages for insert
  with check (auth.uid() = sender_id and not public.blocked_with(recipient_id));

-- ---------------------------------------------------------------------------
-- tagging: only events you were in
-- ---------------------------------------------------------------------------

create function public.was_in_event(p_user uuid, p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships
    where event_id = p_event and user_id = p_user
      and status in ('going', 'needs_reconfirm', 'completed')
  ) or exists (
    select 1 from guide_assignments a join guides g on g.id = a.guide_id
    where a.event_id = p_event and g.profile_id = p_user
  );
$$;

create function public.check_post_tag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.event_id is not null and not was_in_event(new.user_id, new.event_id) then
    raise exception 'You can only tag a trek you were part of.';
  end if;
  return new;
end $$;

create trigger posts_check_tag before insert or update of event_id, user_id on public.posts
  for each row execute function public.check_post_tag();

-- Events the signed-in person can tag a post with, newest first.
create function public.my_taggable_events()
returns table (id text, title text, start_date date)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.start_date
  from events e
  where was_in_event(auth.uid(), e.id)
  order by e.start_date desc;
$$;

-- How many visible posts are tagged to an event. Open to signed-out visitors,
-- who see the count but never the posts.
create function public.tagged_post_count(p_event text) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from posts where event_id = p_event and removed_at is null;
$$;

-- ---------------------------------------------------------------------------
-- reports
-- ---------------------------------------------------------------------------

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('event', 'user', 'message', 'post', 'comment'));

alter table public.reports
  add column status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  add column handled_by uuid references public.profiles (id),
  add column handled_at timestamptz;

create index reports_open_idx on public.reports (target_type, created_at) where status = 'open';

-- People file reports as themselves and can only file open ones.
drop policy "file a report" on public.reports;
create policy "file a report" on public.reports for insert
  with check (auth.uid() = reporter_id and status = 'open' and handled_by is null and handled_at is null);
create policy "staff read reports" on public.reports for select using (public.is_staff());

-- ---------------------------------------------------------------------------
-- staff: remove content, dismiss reports, and the queue
-- ---------------------------------------------------------------------------

create function public.staff_remove_content(p_type text, p_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  if p_type not in ('post', 'comment') then raise exception 'Unknown content type'; end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then raise exception 'Give a reason for the log.'; end if;

  if p_type = 'post' then
    update posts set removed_at = now(), removed_by = auth.uid(), removed_reason = left(trim(p_reason), 1000)
    where id = p_id and removed_at is null;
  else
    update post_comments set removed_at = now(), removed_by = auth.uid(), removed_reason = left(trim(p_reason), 1000)
    where id = p_id and removed_at is null;
  end if;
  if not found then raise exception 'Not found, or already removed'; end if;

  update reports set status = 'actioned', handled_by = auth.uid(), handled_at = now()
  where target_type = p_type and target_id = p_id::text and status = 'open';

  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), p_type || '_removed', p_type, p_id::text, left(trim(p_reason), 1000));
end $$;

create function public.staff_dismiss_report(p_report bigint, p_note text default '')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;

  update reports set status = 'dismissed', handled_by = auth.uid(), handled_at = now()
  where id = p_report and status = 'open';
  if not found then raise exception 'Report not found, or already handled'; end if;

  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), 'report_dismissed', 'report', p_report::text, left(coalesce(trim(p_note), ''), 1000));
end $$;

-- Open reports on posts and comments, oldest first, with what was reported.
create function public.staff_content_reports()
returns table (
  report_id bigint,
  target_type text,
  target_id bigint,
  reason text,
  reported_at timestamptz,
  reporter_name text,
  author_id uuid,
  author_name text,
  body text,
  image_url text,
  post_id bigint,
  content_created_at timestamptz,
  removed_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  return query
    select r.id, r.target_type, r.target_id::bigint, r.reason, r.created_at, rp.name,
           p.user_id, ap.name, p.caption, p.image_url, p.id, p.created_at, p.removed_at
    from reports r
    join posts p on r.target_type = 'post' and p.id = r.target_id::bigint
    join profiles ap on ap.id = p.user_id
    join profiles rp on rp.id = r.reporter_id
    where r.status = 'open'
    union all
    select r.id, r.target_type, r.target_id::bigint, r.reason, r.created_at, rp.name,
           c.user_id, ap.name, c.body, null, c.post_id, c.created_at, c.removed_at
    from reports r
    join post_comments c on r.target_type = 'comment' and c.id = r.target_id::bigint
    join profiles ap on ap.id = c.user_id
    join profiles rp on rp.id = r.reporter_id
    where r.status = 'open'
    order by 5;
end $$;

-- Report ids for posts and comments are numbers; refuse anything else so the
-- staff queue can always read them.
create function public.check_report_target() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.target_type in ('post', 'comment') and new.target_id !~ '^[0-9]+$' then
    raise exception 'Unknown post or comment';
  end if;
  return new;
end $$;

create trigger reports_check_target before insert on public.reports
  for each row execute function public.check_report_target();

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------

grant select, insert, delete on public.blocks to authenticated;
grant select on public.reports to authenticated;

revoke execute on function public.blocked_with(uuid) from public;
revoke execute on function public.post_author(bigint) from public;
revoke execute on function public.was_in_event(uuid, text) from public;
revoke execute on function public.check_post_tag() from public, anon, authenticated;
revoke execute on function public.check_report_target() from public, anon, authenticated;
revoke execute on function public.my_taggable_events() from public;
revoke execute on function public.tagged_post_count(text) from public;
revoke execute on function public.staff_remove_content(text, bigint, text) from public;
revoke execute on function public.staff_dismiss_report(bigint, text) from public;
revoke execute on function public.staff_content_reports() from public;

grant execute on function public.blocked_with(uuid) to authenticated;
grant execute on function public.post_author(bigint) to authenticated;
grant execute on function public.my_taggable_events() to authenticated;
grant execute on function public.tagged_post_count(text) to anon, authenticated;
grant execute on function public.staff_remove_content(text, bigint, text) to authenticated;
grant execute on function public.staff_dismiss_report(bigint, text) to authenticated;
grant execute on function public.staff_content_reports() to authenticated;
