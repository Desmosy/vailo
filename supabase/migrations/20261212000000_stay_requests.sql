-- Slice 11b: Stay Requests.
--
-- A Host asks for beds for their group at one Teahouse on one Night of the
-- Trek Plan, up to 5 days before the start. Staff phone the Teahouse and
-- mark it confirmed or declined. Each person pays the Teahouse themselves:
-- no money goes through Vailo.
--
-- A Stay Request is cancelled on its own when the plan moves that Night to
-- another Stop, when the dates or the Route change, or when the Event is
-- cancelled. If the Teahouse had already said yes, Staff are asked to ring
-- and cancel.

create table public.stay_requests (
  id bigint generated always as identity primary key,
  event_id text not null references public.events (id) on delete cascade,
  -- Night 1 is the night after the first day.
  night smallint not null check (night between 1 and 60),
  teahouse_id text not null references public.teahouses (id),
  -- Copied when asked, so the group sees them without reading the Staff-only table.
  teahouse_name text not null,
  teahouse_phone text,
  beds integer not null check (beds between 1 and 30),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'asked' check (status in ('asked', 'confirmed', 'declined', 'cancelled')),
  -- Why it was declined or cancelled, in words for the group.
  reason text check (reason is null or char_length(reason) <= 300),
  -- A Teahouse that said yes must be rung when it's cancelled.
  needs_call boolean not null default false,
  asked_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id)
);
create index stay_requests_event_idx on public.stay_requests (event_id, night);
create index stay_requests_open_idx on public.stay_requests (status, created_at) where status = 'asked' or needs_call;
-- One Teahouse per Night at a time.
create unique index stay_requests_one_per_night on public.stay_requests (event_id, night) where status in ('asked', 'confirmed');

alter table public.stay_requests enable row level security;
create policy "the group and staff" on public.stay_requests for select using (
  public.is_host(event_id) or public.is_going(event_id) or public.is_event_guide(event_id) or public.is_staff()
);
grant select on public.stay_requests to authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'big_change', 'small_change', 'reconfirm', 'guide_reconfirm', 'guide_silent',
  'guide_changed', 'removed', 'cancelled', 'member_left', 'place_free',
  'request_new', 'request_approved', 'request_declined',
  'attendance_due', 'review_due', 'review_received', 'strike', 'sanction', 'appeal_decided',
  'sanction_lifted', 'medical_released', 'id_reviewed',
  'plan_suggested', 'suggestion_decided', 'stay_decided'
));

-- The Host asks.
create function public.ask_for_beds(p_event text, p_night int, p_teahouse text, p_beds int, p_note text default '')
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  n event_nights%rowtype;
  h teahouses%rowtype;
  new_id bigint;
begin
  perform check_standing('post');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can ask for beds'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if not e.route_pack then raise exception 'Asking for beds comes with the Route Pack'; end if;
  if current_date > e.start_date - 5 then
    raise exception 'It is too late to ask through Vailo: the trek starts in under 5 days. Ring the teahouse yourself; the numbers are in the Route Pack.';
  end if;
  select * into n from event_nights where event_id = p_event and night = p_night;
  if not found or n.stop_id is null then raise exception 'Pick a night on the trail from the Trek Plan first.'; end if;
  select * into h from teahouses where id = p_teahouse;
  if not found or h.stop_id <> n.stop_id then raise exception 'That teahouse is not at % on night %.', n.stop_name, p_night; end if;
  if h.season = 'closed' then raise exception '% is closed this season.', h.name; end if;
  if p_beds < 1 or p_beds > 30 then raise exception 'Ask for between 1 and 30 beds.'; end if;
  if exists (select 1 from stay_requests where event_id = p_event and night = p_night and status in ('asked', 'confirmed')) then
    raise exception 'There is already a request for night %. Cancel it first.', p_night;
  end if;
  insert into stay_requests (event_id, night, teahouse_id, teahouse_name, teahouse_phone, beds, note, asked_by)
  values (p_event, p_night, h.id, h.name, h.phone, p_beds, left(btrim(coalesce(p_note, '')), 300), auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- The Host takes it back. If the Teahouse had said yes, Staff ring to cancel.
create function public.cancel_stay_request(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  r stay_requests%rowtype;
begin
  select * into r from stay_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if not is_host(r.event_id) then raise exception 'Only the host can cancel it'; end if;
  if r.status not in ('asked', 'confirmed') then raise exception 'This request is already closed'; end if;
  update stay_requests set status = 'cancelled', reason = 'The host cancelled it.',
    needs_call = (r.status = 'confirmed'), decided_at = now()
  where id = p_id;
end $$;

-- Staff, after the phone call.
create function public.decide_stay_request(p_id bigint, p_confirmed boolean, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare
  r stay_requests%rowtype;
  e events%rowtype;
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  select * into r from stay_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'asked' then raise exception 'This request was already dealt with'; end if;
  select * into e from events where id = r.event_id;
  update stay_requests set
    status = case when p_confirmed then 'confirmed' else 'declined' end,
    reason = case when p_confirmed then null else nullif(left(btrim(coalesce(p_reason, '')), 300), '') end,
    decided_at = now(), decided_by = auth.uid()
  where id = p_id;
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), case when p_confirmed then 'stay_confirmed' else 'stay_declined' end, 'stay_request', p_id::text,
          r.teahouse_name || ', night ' || r.night || coalesce(', ' || nullif(btrim(p_reason), ''), ''));
  perform notify(e.host_id, 'stay_decided', e.id,
    case when p_confirmed
      then r.teahouse_name || ' has ' || r.beds || ' beds for you on night ' || r.night
      else r.teahouse_name || ' can''t take you on night ' || r.night end,
    case when p_confirmed
      then 'Each person pays the teahouse when you get there.'
      else coalesce(nullif(btrim(p_reason), '') || '. ', '') || 'You can ask another teahouse.' end);
end $$;

-- Staff rang a Teahouse to cancel a stay it had confirmed.
create function public.stay_cancel_rung(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only staff can do this'; end if;
  update stay_requests set needs_call = false where id = p_id and needs_call;
  if not found then raise exception 'Nothing to ring about'; end if;
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), 'stay_cancel_rung', 'stay_request', p_id::text, '');
end $$;

revoke execute on function public.ask_for_beds(text, int, text, int, text) from public, anon;
revoke execute on function public.cancel_stay_request(bigint) from public, anon;
revoke execute on function public.decide_stay_request(bigint, boolean, text) from public, anon;
revoke execute on function public.stay_cancel_rung(bigint) from public, anon;
grant execute on function public.ask_for_beds(text, int, text, int, text) to authenticated;
grant execute on function public.cancel_stay_request(bigint) to authenticated;
grant execute on function public.decide_stay_request(bigint, boolean, text) to authenticated;
grant execute on function public.stay_cancel_rung(bigint) to authenticated;

-- Cancel what no longer fits: everything after a change of dates, Route or
-- way in, or a cancelled Event; a single Night when the plan moves it to
-- another Stop.
create function public.stays_follow_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  why text;
begin
  why := case
    when new.status <> 'open' and old.status = 'open' then 'The trek was cancelled.'
    when (new.start_date, new.end_date) is distinct from (old.start_date, old.end_date) then 'The dates changed.'
    when (new.route_key, new.route_variant) is distinct from (old.route_key, old.route_variant) then 'The route changed.'
  end;
  if why is not null then
    update stay_requests set status = 'cancelled', reason = why, needs_call = (status = 'confirmed'), decided_at = now()
    where event_id = new.id and status in ('asked', 'confirmed');
  elsif new.plan_updated_at is distinct from old.plan_updated_at then
    update stay_requests r set status = 'cancelled', reason = 'The Trek Plan moved this night somewhere else.',
      needs_call = (r.status = 'confirmed'), decided_at = now()
    where r.event_id = new.id and r.status in ('asked', 'confirmed')
      and not exists (
        select 1 from event_nights n join teahouses t on t.stop_id = n.stop_id
        where n.event_id = r.event_id and n.night = r.night and t.id = r.teahouse_id
      );
  end if;
  return null;
end $$;

create trigger events_stays_follow after update on public.events
  for each row execute function public.stays_follow_event();

-- How the trial is judged: Hosts who asked for beds at least once.
drop function public.route_pack_trial();
create function public.route_pack_trial()
returns table (
  event_id text,
  title text,
  route_key text,
  start_date date,
  going bigint,
  opened bigint,
  saved_offline bigint,
  stay_requests bigint
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.route_key, e.start_date,
         (select count(*) from memberships m where m.event_id = e.id and m.status = 'going'),
         (select count(*) from route_pack_uses u where u.event_id = e.id and u.kind = 'opened'),
         (select count(*) from route_pack_uses u where u.event_id = e.id and u.kind = 'saved_offline'),
         (select count(*) from stay_requests s where s.event_id = e.id)
  from events e
  where e.route_pack and public.is_staff()
  order by e.start_date;
$$;

revoke execute on function public.route_pack_trial() from public, anon;
grant execute on function public.route_pack_trial() to authenticated;
