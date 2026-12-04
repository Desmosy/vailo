-- Slice 11, polish step 3: Today, and Check-ins that say where the person was.
--
-- A Check-in can carry the phone's position and the nearest place on the
-- Route ("near Deurali"). The app works the place out from the Route Pack,
-- which may be the offline copy. Both are optional: GPS can be off or slow,
-- and a Check-in without them still says the person was OK.

alter table public.check_ins
  add column lat double precision check (lat is null or lat between -90 and 90),
  add column lng double precision check (lng is null or lng between -180 and 180),
  -- How sure the phone was, in metres.
  add column accuracy_m integer check (accuracy_m is null or accuracy_m >= 0),
  -- "near Deurali, 3,200 m", or "1.2 km off the trail near Bamboo".
  add column place text check (place is null or char_length(place) <= 120),
  add constraint check_ins_position_pair check ((lat is null) = (lng is null));

drop function public.check_in(text, text);
drop function public.check_in_group(text, text);

create function public.check_in(
  p_event text,
  p_note text default '',
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy integer default null,
  p_place text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  role text := role_on(p_event);
begin
  perform check_standing('post');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if role is null then raise exception 'Only people on this trek can check in.'; end if;
  perform check_in_window(e);
  insert into check_ins (event_id, user_id, by_user, by_role, note, lat, lng, accuracy_m, place)
  values (p_event, auth.uid(), auth.uid(), 'self', left(btrim(coalesce(p_note, '')), 200),
          p_lat, p_lng, p_accuracy, nullif(left(btrim(coalesce(p_place, '')), 120), ''));
end $$;

-- The host or guide checks in everyone in the group, themselves included.
-- The group is together, so the position goes on everyone's Check-in.
create function public.check_in_group(
  p_event text,
  p_note text default '',
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy integer default null,
  p_place text default null
) returns int
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  role text := role_on(p_event);
  n int;
  v_note text := left(btrim(coalesce(p_note, '')), 200);
  v_place text := nullif(left(btrim(coalesce(p_place, '')), 120), '');
begin
  perform check_standing('post');
  select * into e from events where id = p_event;
  if not found then raise exception 'Trek not found'; end if;
  if role not in ('host', 'guide') then raise exception 'Only the host or the guide can check in the group.'; end if;
  perform check_in_window(e);
  insert into check_ins (event_id, user_id, by_user, by_role, note, lat, lng, accuracy_m, place)
  select p_event, m.user_id, auth.uid(), case when m.user_id = auth.uid() then 'self' else role end,
         v_note, p_lat, p_lng, p_accuracy, v_place
  from memberships m where m.event_id = p_event and m.status = 'going'
  union all
  select p_event, auth.uid(), auth.uid(), 'self', v_note, p_lat, p_lng, p_accuracy, v_place
  where role = 'guide' and not is_going(p_event);
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.check_in(text, text, double precision, double precision, integer, text) from anon, public;
revoke execute on function public.check_in_group(text, text, double precision, double precision, integer, text) from anon, public;
grant execute on function public.check_in(text, text, double precision, double precision, integer, text) to authenticated;
grant execute on function public.check_in_group(text, text, double precision, double precision, integer, text) to authenticated;

-- The status link shows where each Check-in was made, so an Emergency
-- Contact can pass it on to a rescue if it comes to that.
create or replace function public.status_by_token(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'first_name', first_name(l.user_id),
    'title', e.title,
    'start_date', e.start_date,
    'end_date', e.end_date,
    'start_point', e.start_point,
    'region', e.region,
    'status', e.status,
    'check_ins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', c.created_at,
        'by_role', c.by_role,
        'by_name', case when c.by_role = 'self' then null else first_name(c.by_user) end,
        'note', c.note,
        'place', c.place,
        'lat', c.lat,
        'lng', c.lng,
        'accuracy_m', c.accuracy_m
      ) order by c.created_at desc)
      from (select * from check_ins where event_id = l.event_id and user_id = l.user_id order by created_at desc limit 10) c
    ), '[]'::jsonb)
  )
  from status_links l join events e on e.id = l.event_id
  where l.token = p_token;
$$;
