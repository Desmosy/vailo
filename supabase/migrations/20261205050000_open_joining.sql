-- Launch: an account is enough. There is no phone check yet and no ID check
-- for visitors, so requiring both would stop everyone from joining or hosting
-- (decided 3 Dec 2026, see the launch plan).
--
--   * Verified now means one thing: Staff checked the person's ID by hand
--     (id_verified_at). It is a badge Hosts weigh, not a gate.
--   * Joining, hosting, posting, commenting, liking and direct messages no
--     longer need it. Joining still needs an Emergency Contact, and bans and
--     blocks (standing) still apply.
--   * phone_verified_at stays for when phone codes are added.

create or replace function public.is_verified()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select id_verified_at is not null from profiles where id = auth.uid()), false);
$$;

drop trigger posts_require_verified on public.posts;
drop trigger post_comments_require_verified on public.post_comments;
drop trigger post_likes_require_verified on public.post_likes;
drop trigger direct_messages_require_verified on public.direct_messages;

-- join_event and check_event_rules as they were, without the Verified check.

CREATE OR REPLACE FUNCTION public.join_event(p_event text, p_note text DEFAULT ''::text, p_invite text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.check_event_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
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
end $function$;
