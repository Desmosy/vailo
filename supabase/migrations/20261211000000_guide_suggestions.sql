-- Slice 11, polish step 5b: Guide suggestions.
--
-- The Event's Guide can propose a different Trek Plan (other nights, another
-- way in). Nothing changes until the Host accepts it, which they do by saving
-- the plan from the suggestion with the usual checks and acknowledgement.
-- Suggestions are written by the `route-pack` function, which works out the
-- numbers, so they can be shown next to the current plan.

create table public.plan_suggestions (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  by_user uuid not null references public.profiles (id) on delete cascade,
  variant text,
  -- One Stop id (or null, off the trail) per Night, as the Trek Plan.
  nights jsonb not null,
  -- The suggested plan's days and numbers, worked out by the function.
  plan jsonb not null,
  pace text not null check (pace in ('relaxed', 'steady', 'fast')),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index plan_suggestions_event_idx on public.plan_suggestions (event_id, created_at desc);
-- A Guide has at most one suggestion waiting on each Event.
create unique index plan_suggestions_one_pending on public.plan_suggestions (event_id, by_user) where status = 'pending';

alter table public.plan_suggestions enable row level security;
create policy "host, the guide who made it, and staff" on public.plan_suggestions for select using (
  by_user = auth.uid() or public.is_staff() or public.is_host(event_id)
);
grant select on public.plan_suggestions to authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent',
  'guide_changed', 'removed', 'cancelled', 'member_left', 'place_free',
  'request_new', 'request_approved', 'request_declined',
  'attendance_due', 'review_due', 'review_received', 'strike', 'sanction', 'appeal_decided',
  'sanction_lifted', 'medical_released', 'id_reviewed',
  'plan_suggested', 'suggestion_decided'
));

-- Written by the route-pack function after it has checked the caller is the
-- Event's Guide. A newer suggestion replaces the Guide's waiting one.
create function public.suggest_trek_plan(
  p_event text,
  p_guide uuid,
  p_variant text,
  p_nights jsonb,
  p_plan jsonb,
  p_pace text,
  p_note text
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  new_id bigint;
begin
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started, so its plan can''t change.'; end if;
  update plan_suggestions set status = 'withdrawn', decided_at = now()
  where event_id = p_event and by_user = p_guide and status = 'pending';
  insert into plan_suggestions (event_id, by_user, variant, nights, plan, pace, note)
  values (p_event, p_guide, p_variant, p_nights, p_plan, p_pace, left(btrim(coalesce(p_note, '')), 500))
  returning id into new_id;
  perform notify(e.host_id, 'plan_suggested', p_event,
    first_name(p_guide) || ' suggested a change to the Trek Plan',
    'Have a look at it on ' || e.title || '. Nothing changes unless you accept it.');
  return new_id;
end $$;

revoke execute on function public.suggest_trek_plan(text, uuid, text, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.suggest_trek_plan(text, uuid, text, jsonb, jsonb, text, text) to service_role;

-- The Host saved the plan from a suggestion (called by the function after
-- save_trek_plan succeeded).
create function public.accept_plan_suggestion(p_id bigint, p_host uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s plan_suggestions%rowtype;
begin
  select * into s from plan_suggestions where id = p_id for update;
  if not found or s.status <> 'pending' then return; end if;
  if not exists (select 1 from events where id = s.event_id and host_id = p_host) then
    raise exception 'Only the host can accept a suggestion';
  end if;
  update plan_suggestions set status = 'accepted', decided_at = now() where id = p_id;
  perform notify(s.by_user, 'suggestion_decided', s.event_id,
    first_name(p_host) || ' accepted your Trek Plan suggestion', 'The group has been told about the new plan.');
end $$;

revoke execute on function public.accept_plan_suggestion(bigint, uuid) from public, anon, authenticated;
grant execute on function public.accept_plan_suggestion(bigint, uuid) to service_role;

-- The Host says no.
create function public.decline_plan_suggestion(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  s plan_suggestions%rowtype;
begin
  select * into s from plan_suggestions where id = p_id for update;
  if not found then raise exception 'Suggestion not found'; end if;
  if not is_host(s.event_id) then raise exception 'Only the host can decline a suggestion'; end if;
  if s.status <> 'pending' then raise exception 'This suggestion was already dealt with'; end if;
  update plan_suggestions set status = 'declined', decided_at = now() where id = p_id;
  perform notify(s.by_user, 'suggestion_decided', s.event_id,
    first_name(auth.uid()) || ' kept the current Trek Plan', 'Your suggestion was declined. You can talk it over in the group chat.');
end $$;

-- The Guide takes it back.
create function public.withdraw_plan_suggestion(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update plan_suggestions set status = 'withdrawn', decided_at = now()
  where id = p_id and by_user = auth.uid() and status = 'pending';
  if not found then raise exception 'Nothing to withdraw'; end if;
end $$;

revoke execute on function public.decline_plan_suggestion(bigint) from public, anon;
revoke execute on function public.withdraw_plan_suggestion(bigint) from public, anon;
grant execute on function public.decline_plan_suggestion(bigint) to authenticated;
grant execute on function public.withdraw_plan_suggestion(bigint) to authenticated;
