-- Staff area (slice 9): the queues Staff work from, every action logged.
--
--   * Reports on treks, people and messages (posts and comments were slice 5).
--   * Strikes and bans: safety or fraud bans, lifting a penalty, voiding a Strike.
--   * Appeals: one per decision, upheld or overturned. Overturning lifts the
--     penalty and voids the Strike behind it.
--   * Medical Info releases, on request from an Emergency Contact or a rescue
--     service. Logged, and the member is told.
--   * Citizenship cards for Locals: uploaded to a restricted bucket only Staff
--     can read, reviewed by hand, and deleted straight after. We keep the
--     verified flag, the reviewer, the date and the last 4 characters.
--     Supabase only deletes stored files through the Storage API, so the Staff
--     screen deletes the photo right after the decision; the queue keeps any
--     decided card whose photo isn't gone yet until it is.
--   * Every action goes to staff_actions.
--
-- Whether Staff may act on cases involving themselves is still on hold.

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent',
  'guide_changed', 'removed', 'cancelled', 'member_left', 'place_free',
  'request_new', 'request_approved', 'request_declined',
  'attendance_due', 'review_due', 'review_received', 'strike', 'sanction', 'appeal_decided',
  'sanction_lifted', 'medical_released', 'id_reviewed'
));

create function public.require_staff() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
end $$;

create function public.log_staff(p_action text, p_type text, p_id text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), p_action, p_type, p_id, left(coalesce(btrim(p_note), ''), 1000));
$$;

-- ---------------------------------------------------------------------------
-- reports on treks, people and messages
-- ---------------------------------------------------------------------------

create function public.staff_other_reports()
returns table (
  report_id bigint, target_type text, target_id text, reason text, reported_at timestamptz,
  reporter_name text, subject_id uuid, subject_name text, event_id text, event_title text, body text
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_staff();
  return query
    select r.id, r.target_type, r.target_id, r.reason, r.created_at, rp.name,
           e.host_id, hp.name, e.id, e.title, e.description
    from reports r
    join events e on r.target_type = 'event' and e.id = r.target_id
    join profiles hp on hp.id = e.host_id
    join profiles rp on rp.id = r.reporter_id
    where r.status = 'open'
    union all
    select r.id, r.target_type, r.target_id, r.reason, r.created_at, rp.name,
           p.id, p.name, null::text, null::text, p.bio
    from reports r
    join profiles p on r.target_type = 'user'
      and r.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and p.id = r.target_id::uuid
    join profiles rp on rp.id = r.reporter_id
    where r.status = 'open'
    union all
    select r.id, r.target_type, r.target_id, r.reason, r.created_at, rp.name,
           m.user_id, mp.name, e.id, e.title, m.body
    from reports r
    join messages m on r.target_type = 'message' and r.target_id ~ '^[0-9]+$' and m.id = r.target_id::bigint
    join profiles mp on mp.id = m.user_id
    join events e on e.id = m.event_id
    join profiles rp on rp.id = r.reporter_id
    where r.status = 'open'
    order by 5;
end $$;

-- Close a report as dealt with (the action itself is logged by its own function).
create function public.staff_close_report(p_report bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Give a note for the log.'; end if;
  update reports set status = 'actioned', handled_by = auth.uid(), handled_at = now()
  where id = p_report and status = 'open';
  if not found then raise exception 'Report not found, or already handled'; end if;
  perform log_staff('report_actioned', 'report', p_report::text, p_note);
end $$;

-- Remove a message from a group chat or the public questions.
create function public.staff_remove_message(p_message bigint, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  m messages%rowtype;
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason for the log.'; end if;
  delete from messages where id = p_message returning * into m;
  if not found then raise exception 'Message not found, or already removed'; end if;
  update reports set status = 'actioned', handled_by = auth.uid(), handled_at = now()
  where target_type = 'message' and target_id = p_message::text and status = 'open';
  -- Keep what it said, for appeals.
  perform log_staff('message_removed', 'message', p_message::text,
    btrim(p_reason) || ' | by ' || m.user_id || ' on ' || m.event_id || ': ' || left(m.body, 400));
end $$;

-- ---------------------------------------------------------------------------
-- strikes and bans
-- ---------------------------------------------------------------------------

-- Safety or fraud: an instant ban.
create function public.staff_ban(p_user uuid, p_cause text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  if p_cause not in ('safety', 'fraud') then raise exception 'A ban is for a safety or fraud reason.'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Say what happened, for the log and the person.'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'Person not found'; end if;
  if standing(p_user) = 'banned' then raise exception 'This person is already banned.'; end if;
  insert into sanctions (user_id, kind, cause, note, created_by)
  values (p_user, 'ban', p_cause, left(btrim(p_note), 1000), auth.uid());
  perform log_staff('ban_' || p_cause, 'user', p_user::text, p_note);
  perform notify(p_user, 'sanction', null, 'Your account is banned',
    'Our team banned your account for a ' || p_cause || ' reason: ' || left(btrim(p_note), 300) || ' You can appeal once from your profile.');
end $$;

create function public.staff_lift_sanction(p_sanction bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s sanctions%rowtype;
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Give a note for the log.'; end if;
  update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = left(btrim(p_note), 1000)
  where id = p_sanction and lifted_at is null
  returning * into s;
  if not found then raise exception 'Not found, or already lifted'; end if;
  if s.kind = 'guide_suspended' then update guides set suspended_at = null where id = s.guide_id; end if;
  perform log_staff('sanction_lifted', 'sanction', p_sanction::text, p_note);
  perform notify(coalesce(s.user_id, (select profile_id from guides where id = s.guide_id)), 'sanction_lifted', null,
    case s.kind when 'warning' then 'A warning was removed' when 'block' then 'Your block was lifted'
      when 'ban' then 'Your ban was lifted' else 'Your guide badge is back' end,
    'Our team looked at it again.');
end $$;

create function public.staff_void_strike(p_strike bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Give a note for the log.'; end if;
  if not exists (select 1 from strikes where id = p_strike and voided_at is null) then
    raise exception 'Not found, or already voided';
  end if;
  perform void_strike(p_strike, btrim(p_note));
  perform log_staff('strike_voided', 'strike', p_strike::text, p_note);
end $$;

-- ---------------------------------------------------------------------------
-- appeals
-- ---------------------------------------------------------------------------

create function public.staff_decide_appeal(p_appeal bigint, p_overturn boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  a appeals%rowtype;
  s sanctions%rowtype;
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Give a note. The person sees it.'; end if;
  update appeals set status = case when p_overturn then 'overturned' else 'upheld' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = left(btrim(p_note), 1000)
  where id = p_appeal and status = 'open'
  returning * into a;
  if not found then raise exception 'Appeal not found, or already decided'; end if;

  select * into s from sanctions where id = a.sanction_id;
  if p_overturn then
    if s.strike_id is not null then
      perform void_strike(s.strike_id, 'Appeal overturned: ' || btrim(p_note));
    end if;
    update sanctions set lifted_at = now(), lifted_by = auth.uid(), lift_note = 'Appeal overturned: ' || left(btrim(p_note), 900)
    where id = s.id and lifted_at is null;
    if s.kind = 'guide_suspended' then update guides set suspended_at = null where id = s.guide_id; end if;
  end if;

  perform log_staff(case when p_overturn then 'appeal_overturned' else 'appeal_upheld' end, 'appeal', p_appeal::text, p_note);
  perform notify(a.user_id, 'appeal_decided', null,
    case when p_overturn then 'Your appeal was accepted' else 'Your appeal was turned down' end, left(btrim(p_note), 500));
end $$;

-- ---------------------------------------------------------------------------
-- Medical Info release
-- ---------------------------------------------------------------------------

create function public.staff_release_medical(p_user uuid, p_requested_by text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare
  info text;
begin
  perform require_staff();
  if char_length(btrim(coalesce(p_requested_by, ''))) < 3 then
    raise exception 'Say who asked: their name and whether they are the emergency contact or a rescue service.';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Say why it is needed, for the log.'; end if;
  select notes into info from medical_info where user_id = p_user;
  if info is null or btrim(info) = '' then raise exception 'This person has no medical info.'; end if;

  insert into medical_access_log (user_id, read_by, read_as, requested_by, note)
  values (p_user, auth.uid(), 'staff', left(btrim(p_requested_by), 200), left(btrim(p_note), 1000));
  perform log_staff('medical_released', 'user', p_user::text, 'Asked by ' || btrim(p_requested_by) || ': ' || btrim(p_note));
  perform notify(p_user, 'medical_released', null, 'Our team shared your medical info',
    'It was asked for by ' || left(btrim(p_requested_by), 200) || '. You can see every read on your profile.');
  return info;
end $$;

-- ---------------------------------------------------------------------------
-- citizenship cards
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('id-cards', 'id-cards', false, 8388608, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- People upload into their own folder and can't read it back. Only Staff read
-- and delete.
create policy "upload own id card" on storage.objects for insert to authenticated
  with check (bucket_id = 'id-cards' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "staff view id cards" on storage.objects for select to authenticated
  using (bucket_id = 'id-cards' and public.is_staff());
create policy "staff delete id cards" on storage.objects for delete to authenticated
  using (bucket_id = 'id-cards' and public.is_staff());

create table public.id_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Null once the photo is deleted.
  image_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  -- Kept after review: the last 4 characters of the citizenship number.
  id_partial text check (id_partial ~ '^[0-9A-Za-z/-]{4}$'),
  note text not null default '' check (char_length(note) <= 1000),
  image_deleted_at timestamptz
);
create unique index id_reviews_one_pending on public.id_reviews (user_id) where status = 'pending';
alter table public.id_reviews enable row level security;
create policy "see own id reviews" on public.id_reviews for select using (user_id = auth.uid() or public.is_staff());
grant select on public.id_reviews to authenticated;

create function public.submit_id_card(p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if coalesce((select is_local from profile_private where id = auth.uid()), false) is not true then
    raise exception 'Citizenship cards are for Nepali citizens. Set "Nepali citizen" on your profile first.';
  end if;
  if (select id_verified_at from profiles where id = auth.uid()) is not null then
    raise exception 'Your ID is already verified.';
  end if;
  if split_part(p_path, '/', 1) <> auth.uid()::text then raise exception 'Upload the photo to your own folder.'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'id-cards' and name = p_path) then
    raise exception 'The photo did not upload. Try again.';
  end if;
  if exists (select 1 from id_reviews where user_id = auth.uid() and status = 'pending') then
    raise exception 'We are already checking a card for you.';
  end if;
  insert into id_reviews (user_id, image_path) values (auth.uid(), p_path);
end $$;

-- Returns the photo's path so the Staff screen can delete it straight away.
create function public.staff_review_id(p_review bigint, p_approve boolean, p_partial text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare
  r id_reviews%rowtype;
begin
  perform require_staff();
  select * into r from id_reviews where id = p_review for update;
  if not found or r.status <> 'pending' then raise exception 'Not found, or already reviewed'; end if;
  if r.user_id = auth.uid() then raise exception 'Someone else on the team has to check your own card.'; end if;
  if p_approve and coalesce(btrim(p_partial), '') !~ '^[0-9A-Za-z/-]{4}$' then
    raise exception 'Enter the last 4 characters of the citizenship number.';
  end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'Say why, so the person knows what to fix.';
  end if;

  update id_reviews set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = auth.uid(), reviewed_at = now(),
         id_partial = case when p_approve then btrim(p_partial) end, note = left(coalesce(btrim(p_note), ''), 1000)
  where id = p_review;
  if p_approve then
    update profiles set id_verified_at = now() where id = r.user_id;
  end if;

  perform log_staff(case when p_approve then 'id_approved' else 'id_rejected' end, 'user', r.user_id::text, p_note);
  perform notify(r.user_id, 'id_reviewed', null,
    case when p_approve then 'Your ID is verified' else 'We could not verify your card' end,
    case when p_approve then 'Your citizenship card photo has been deleted. We keep only that you are verified.'
         else left(btrim(p_note), 300) || ' Your photo has been deleted. You can upload a new one.' end);
  return r.image_path;
end $$;

-- Called once the Storage API has deleted the photo.
create function public.staff_id_image_deleted(p_review bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_staff();
  update id_reviews set image_path = null, image_deleted_at = now()
  where id = p_review and status <> 'pending' and image_path is not null;
end $$;

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------

revoke execute on function public.require_staff() from anon, authenticated, public;
revoke execute on function public.log_staff(text, text, text, text) from anon, authenticated, public;

revoke execute on function public.staff_other_reports() from anon, public;
revoke execute on function public.staff_close_report(bigint, text) from anon, public;
revoke execute on function public.staff_remove_message(bigint, text) from anon, public;
revoke execute on function public.staff_ban(uuid, text, text) from anon, public;
revoke execute on function public.staff_lift_sanction(bigint, text) from anon, public;
revoke execute on function public.staff_void_strike(bigint, text) from anon, public;
revoke execute on function public.staff_decide_appeal(bigint, boolean, text) from anon, public;
revoke execute on function public.staff_release_medical(uuid, text, text) from anon, public;
revoke execute on function public.submit_id_card(text) from anon, public;
revoke execute on function public.staff_review_id(bigint, boolean, text, text) from anon, public;
revoke execute on function public.staff_id_image_deleted(bigint) from anon, public;

grant execute on function public.staff_other_reports() to authenticated;
grant execute on function public.staff_close_report(bigint, text) to authenticated;
grant execute on function public.staff_remove_message(bigint, text) to authenticated;
grant execute on function public.staff_ban(uuid, text, text) to authenticated;
grant execute on function public.staff_lift_sanction(bigint, text) to authenticated;
grant execute on function public.staff_void_strike(bigint, text) to authenticated;
grant execute on function public.staff_decide_appeal(bigint, boolean, text) to authenticated;
grant execute on function public.staff_release_medical(uuid, text, text) to authenticated;
grant execute on function public.submit_id_card(text) to authenticated;
grant execute on function public.staff_review_id(bigint, boolean, text, text) to authenticated;
grant execute on function public.staff_id_image_deleted(bigint) to authenticated;
