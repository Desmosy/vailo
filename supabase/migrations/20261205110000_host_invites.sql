-- A host can invite someone who has a Synoh profile straight into the group.
-- The person is told, and joining is one tap with no wait for approval. They still agree
-- themselves, and every usual check still runs (emergency contact, women-only, free dates,
-- room in the group), so nobody holds a place they did not take.

create table public.member_invites (
  event_id text not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.member_invites enable row level security;
create policy "see own or hosted invites" on public.member_invites for select
  using (user_id = auth.uid() or public.is_host(event_id));
revoke all on public.member_invites from anon, authenticated;
grant select on public.member_invites to authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array[
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent', 'guide_changed', 'removed',
  'cancelled', 'member_left', 'place_free', 'request_new', 'request_approved', 'request_declined',
  'attendance_due', 'review_due', 'review_received', 'strike', 'sanction', 'appeal_decided',
  'sanction_lifted', 'medical_released', 'id_reviewed', 'invited']));

create function public.invite_member(p_event text, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if p_user = e.host_id then raise exception 'You are already in the group'; end if;
  if not exists (select 1 from profiles where id = p_user and name <> '') then raise exception 'Person not found'; end if;
  if exists (select 1 from memberships where event_id = p_event and user_id = p_user and status = 'going') then
    raise exception 'This person is already in the group';
  end if;
  -- Said the same way whoever blocked whom, and for an account that cannot join right now.
  if blocked_with(p_user) or standing(p_user) <> 'ok' then
    raise exception 'This person can''t be invited right now.';
  end if;
  if (select count(*) from member_invites where event_id = p_event) >= 20 then
    raise exception 'You have 20 invites waiting. Cancel one first.';
  end if;

  insert into member_invites (event_id, user_id, invited_by) values (p_event, p_user, auth.uid())
  on conflict do nothing;
  if found then
    perform notify(p_user, 'invited', p_event, left(first_name(auth.uid()) || ' invited you to ' || e.title, 200),
      'Open the trek to join the group. You do not need to wait for approval.');
  end if;
end $$;

create function public.cancel_member_invite(p_event text, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_host(p_event) and p_user is distinct from auth.uid() then
    raise exception 'Only the host can do this';
  end if;
  delete from member_invites where event_id = p_event and user_id = p_user;
end $$;

revoke execute on function public.invite_member(text, uuid), public.cancel_member_invite(text, uuid) from public, anon;
grant execute on function public.invite_member(text, uuid), public.cancel_member_invite(text, uuid) to authenticated;

-- Asking to join with an invite waiting: straight in, if there is room.
do $$
declare
  def text;
  anchor constant text := '  if e.capacity is not null and group_count(p_event) >= e.capacity then
    new_status := ''waitlisted'';';
begin
  def := pg_get_functiondef('public.join_event(text, text, text)'::regprocedure);
  if position(anchor in def) = 0 then
    raise exception 'host_invites migration: expected text not found in join_event';
  end if;
  def := replace(def, anchor,
'  if exists (select 1 from member_invites where event_id = p_event and user_id = auth.uid())
     and (e.capacity is null or group_count(p_event) < e.capacity) then
    insert into memberships (event_id, user_id, status, reconfirm, reconfirm_reason, reconfirm_asked_at)
    values (p_event, auth.uid(), ''going'',
            case when e.start_prompt_at is not null then ''needed'' end,
            case when e.start_prompt_at is not null then ''starting_soon'' end,
            case when e.start_prompt_at is not null then now() end)
    on conflict (event_id, user_id) do update
      set status = ''going'', created_at = now(), left_at = null,
          reconfirm = excluded.reconfirm, reconfirm_reason = excluded.reconfirm_reason,
          reconfirm_asked_at = excluded.reconfirm_asked_at, reconfirmed_at = null;
    delete from member_invites where event_id = p_event and user_id = auth.uid();
    update join_requests j set status = ''withdrawn'', decided_at = now()
    from events o
    where j.user_id = auth.uid() and j.status in (''pending'', ''waitlisted'')
      and o.id = j.event_id and o.start_date <= e.end_date and o.end_date >= e.start_date;
    perform notify(e.host_id, ''request_approved'', p_event,
      left(first_name(auth.uid()) || '' joined '' || e.title, 200), ''They took up your invite.'');
    return ''going'';
  end if;

' || anchor);
  execute def;
end $$;
