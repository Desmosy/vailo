-- Commitment: a place in a group is either confirmed or given back.
--
-- 1. Reconfirm has a deadline. Anyone asked to reconfirm (3 days before the start, or after
--    a big change) has 24 hours. After that their place is released with no strike, so the
--    host knows the real head count two days before the start.
-- 2. Someone approved inside the last 3 days is asked to reconfirm straight away. Before
--    this they were never asked.
-- 3. One person cannot hold places on treks whose dates overlap. Asking, being approved and
--    hosting all check it, and being approved withdraws their other requests for those dates.
-- 4. The record hosts see now counts places given up, not only no-shows.

-- The title of an open trek this person is going on that overlaps these dates, or null.
create function public.busy_on(p_user uuid, p_event text, p_start date, p_end date)
returns text language sql stable security definer set search_path = public as $$
  select e.title from memberships m join events e on e.id = m.event_id
  where m.user_id = p_user and m.status = 'going' and e.status = 'open'
    and e.id is distinct from p_event
    and e.start_date <= p_end and e.end_date >= p_start
  order by e.start_date limit 1;
$$;
revoke execute on function public.busy_on(uuid, text, date, date) from public, anon, authenticated;

-- Hosting counts as going, so a new trek cannot overlap one you are already on.
create function public.event_dates_free() returns trigger
language plpgsql security definer set search_path = public as $$
declare clash text;
begin
  if auth.uid() is null then return new; end if;
  clash := busy_on(new.host_id, new.id, new.start_date, new.end_date);
  if clash is not null then
    raise exception 'You are already going on "%" on these dates. Pick other dates or leave that trek first.', clash;
  end if;
  return new;
end $$;
create trigger events_dates_free before insert on public.events
  for each row execute function public.event_dates_free();

-- Places nobody reconfirmed within 24 hours go back to the group. Not a strike.
create function public.release_unconfirmed() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  waiting int;
begin
  for r in
    select m.event_id, m.user_id, e.title, e.host_id
    from memberships m join events e on e.id = m.event_id
    where m.status = 'going' and m.reconfirm = 'needed'
      and m.reconfirm_asked_at < now() - interval '24 hours'
      and m.user_id <> e.host_id
      and e.status = 'open' and e.start_date > current_date
    for update of m
  loop
    update memberships set status = 'left', left_at = now()
    where event_id = r.event_id and user_id = r.user_id;
    perform notify(r.user_id, 'reconfirm', r.event_id, left('Your place on ' || r.title || ' was released', 200),
      'You did not reconfirm within 24 hours. This is not a strike. If you still want to come, ask to join again.');
    perform notify(r.host_id, 'member_left', r.event_id,
      left(first_name(r.user_id) || ' did not reconfirm ' || r.title, 200), 'Their place is free again.');
    select count(*) into waiting from join_requests where event_id = r.event_id and status = 'waitlisted';
    if waiting > 0 then
      perform notify(r.host_id, 'place_free', r.event_id, left('A place opened up on ' || r.title, 200),
        case when waiting = 1 then '1 person is on the waitlist.' else waiting || ' people are on the waitlist.' end);
    end if;
  end loop;
end $$;
revoke execute on function public.release_unconfirmed() from public, anon, authenticated;

-- Small edits to existing functions, done in place so the rest of each body stays as it is.
do $$
declare
  def text;
  procedure_missing constant text := 'commitment migration: expected text not found in ';
begin
  -- The reminder job also releases unanswered places, and the ask names the deadline.
  def := pg_get_functiondef('public.run_reminders()'::regprocedure);
  if position('perform expire_stale_requests();' in def) = 0
     or position('Reconfirm you are coming, or drop out now with no penalty.' in def) = 0 then
    raise exception '%', procedure_missing || 'run_reminders';
  end if;
  def := replace(def, 'perform expire_stale_requests();',
    'perform expire_stale_requests();' || chr(10) || '  perform release_unconfirmed();');
  def := replace(def, 'Reconfirm you are coming, or drop out now with no penalty.',
    'Reconfirm within 24 hours or your place is released. You can also drop out now with no penalty.');
  execute def;

  def := pg_get_functiondef('public.apply_big_change(text, text)'::regprocedure);
  if position('Reconfirm if you are still in, or drop out with no penalty.' in def) = 0 then
    raise exception '%', procedure_missing || 'apply_big_change';
  end if;
  def := replace(def, 'Reconfirm if you are still in, or drop out with no penalty.',
    'Reconfirm within 24 hours if you are still in, or your place is released. Dropping out has no penalty.');
  execute def;

  -- Asking to join checks your dates are free.
  def := pg_get_functiondef('public.join_event(text, text, text)'::regprocedure);
  if position('  -- Who may ask.' in def) = 0 then
    raise exception '%', procedure_missing || 'join_event';
  end if;
  def := replace(def, '  -- Who may ask.',
    '  if busy_on(auth.uid(), p_event, e.start_date, e.end_date) is not null then' || chr(10) ||
    '    raise exception ''You are already going on "%" on these dates. Leave that trek first if you would rather join this one.'',' || chr(10) ||
    '      busy_on(auth.uid(), p_event, e.start_date, e.end_date);' || chr(10) ||
    '  end if;' || chr(10) || chr(10) || '  -- Who may ask.');
  execute def;
end $$;

create or replace function public.respond_to_request(p_request bigint, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  r join_requests%rowtype;
  e events%rowtype;
  soon boolean;
begin
  perform expire_stale_requests();

  select * into r from join_requests where id = p_request;
  if not found then raise exception 'Request not found'; end if;
  select * into e from events where id = r.event_id for update;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if r.status = 'expired' then raise exception 'This request ran out of time'; end if;
  if r.status not in ('pending', 'waitlisted') then raise exception 'This request was already answered'; end if;

  if not p_approve then
    update join_requests set status = 'declined', decided_at = now() where id = p_request;
    return;
  end if;

  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started'; end if;
  if standing(r.user_id) <> 'ok' then
    raise exception 'This person can''t join treks right now. Decline the request instead.';
  end if;
  if busy_on(r.user_id, e.id, e.start_date, e.end_date) is not null then
    raise exception 'This person has since joined another trek on these dates. Decline the request instead.';
  end if;
  if e.capacity is not null and group_count(e.id) >= e.capacity then
    raise exception 'The group is full. Raise the group size or wait for someone to leave.';
  end if;

  -- The 3-day reconfirm ask has already gone out: ask this person now.
  soon := e.start_prompt_at is not null;
  insert into memberships (event_id, user_id, status, reconfirm, reconfirm_reason, reconfirm_asked_at)
  values (e.id, r.user_id, 'going',
          case when soon then 'needed' end, case when soon then 'starting_soon' end, case when soon then now() end)
  on conflict (event_id, user_id) do update
    set status = 'going', created_at = now(), left_at = null,
        reconfirm = excluded.reconfirm, reconfirm_reason = excluded.reconfirm_reason,
        reconfirm_asked_at = excluded.reconfirm_asked_at, reconfirmed_at = null;
  update join_requests set status = 'approved', decided_at = now() where id = p_request;

  if soon then
    perform notify(r.user_id, 'reconfirm', e.id, left('Still coming? ' || e.title, 200),
      'The trek starts on ' || to_char(e.start_date, 'FMDD Mon') || '. Reconfirm within 24 hours or your place is released. After you reconfirm, dropping out counts as a no-show.');
  end if;

  -- They are in, so their other requests for these dates fall away.
  update join_requests j set status = 'withdrawn', decided_at = now()
  from events o
  where j.user_id = r.user_id and j.status in ('pending', 'waitlisted') and j.id <> r.id
    and o.id = j.event_id and o.start_date <= e.end_date and o.end_date >= e.start_date;
end $$;

-- Places given up count on the record: left by choice or released for not reconfirming.
-- Leaving after a big change, or a trek the host cancelled, is not counted.
create or replace function public.profile_record(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'treks', (select count(*) from memberships m join events e on e.id = m.event_id
              where m.user_id = p_user and m.status = 'going' and e.status = 'open'
                and e.end_date < current_date and m.attendance is distinct from 'no_show'),
    'no_shows', (select count(*) from memberships where user_id = p_user
                 and (attendance = 'no_show' or status = 'no_show')),
    'drop_outs', (select count(*) from memberships m join events e on e.id = m.event_id
                  where m.user_id = p_user and m.status = 'left' and e.status = 'open'
                    and m.reconfirm_reason is distinct from 'big_change'),
    'reviews', (select count(*) from reviews r where r.subject_user = p_user and review_is_public(r.id)),
    'yes', (select count(*) from reviews r where r.subject_user = p_user and r.would_again and review_is_public(r.id))
  );
$$;
