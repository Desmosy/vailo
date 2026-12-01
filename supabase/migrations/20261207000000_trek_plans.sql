-- Slice 11, polish step 2: the Trek Plan, its Pace and altitude warnings.
--
-- A Trek Plan is where the group sleeps each Night. The numbers for each day
-- (distance, climb, hours, sleeping height, warnings) and the Pace are worked
-- out by the `route-pack` function from the Route Pack, never sent by the app,
-- so a Host can't label a hard plan easy. That function writes through
-- save_trek_plan(), which only the service role may call.

alter table public.events
  add column pace text check (pace is null or pace in ('relaxed', 'steady', 'fast')),
  -- One entry per walking or travel day, for showing the plan without the pack.
  add column plan_days jsonb,
  -- Why the Pace is what it is, in words ("8 h on day 5").
  add column plan_reasons jsonb,
  add column plan_warnings integer not null default 0,
  add column plan_updated_at timestamptz,
  add column plan_acknowledged_at timestamptz;

-- Where the group sleeps each Night. Night 1 is the night after the first day.
-- A null Stop is a Night off the trail (Pokhara, travel, spare).
create table public.event_nights (
  event_id text not null references public.events (id) on delete cascade,
  night smallint not null check (night between 1 and 60),
  stop_id text,
  stop_name text not null,
  stop_ele integer,
  primary key (event_id, night)
);

alter table public.event_nights enable row level security;
create policy "trek plans are public" on public.event_nights for select using (true);
grant select on public.event_nights to anon, authenticated;

-- Joiners confirm they have read a Fast or warned plan before asking to join.
create table public.plan_acknowledgements (
  event_id text not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  pace text,
  acknowledged_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.plan_acknowledgements enable row level security;
create policy "see own, or as host or staff" on public.plan_acknowledgements for select using (
  user_id = auth.uid() or public.is_staff()
  or exists (select 1 from events e where e.id = event_id and e.host_id = auth.uid())
);
grant select on public.plan_acknowledgements to authenticated;

create function public.acknowledge_trek_plan(p_event text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into plan_acknowledgements (event_id, user_id, pace)
  select id, auth.uid(), pace from events where id = p_event
  on conflict (event_id, user_id) do update set pace = excluded.pace, acknowledged_at = now();
end;
$$;

revoke execute on function public.acknowledge_trek_plan(text) from public, anon;
grant execute on function public.acknowledge_trek_plan(text) to authenticated;

-- A Fast or warned plan can't be joined without reading it first, and
-- reading an older version of the plan doesn't count.
create function public.join_requires_plan_read() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  select * into e from events where id = new.event_id;
  if e.pace = 'fast' or e.plan_warnings > 0 then
    if not exists (
      select 1 from plan_acknowledgements a
      where a.event_id = new.event_id and a.user_id = new.user_id and a.acknowledged_at >= e.plan_updated_at
    ) then
      raise exception 'Read the Trek Plan and confirm you are fit for it before asking to join.';
    end if;
  end if;
  return new;
end;
$$;

create trigger join_requests_require_plan_read before insert on public.join_requests
  for each row execute function public.join_requires_plan_read();

-- Written by the route-pack function after it has checked the caller is the
-- Host and worked out the numbers. p_harder lists what got harder than the
-- last plan, which makes it a Big change.
create function public.save_trek_plan(
  p_event text,
  p_host uuid,
  p_nights jsonb,
  p_days jsonb,
  p_pace text,
  p_reasons jsonb,
  p_warnings integer,
  p_harder jsonb,
  p_raise_min_level boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  had_plan boolean;
  who text;
  summary text;
  new_end date;
  big jsonb := p_harder;
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> p_host then raise exception 'Only the host can change the Trek Plan'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.start_date <= current_date then raise exception 'This trek has already started, so its plan can''t change.'; end if;
  if jsonb_array_length(p_nights) not between 1 and 30 then
    raise exception 'A Trek Plan has between 1 and 30 nights.';
  end if;
  -- More or fewer nights moves the end date.
  new_end := e.start_date + jsonb_array_length(p_nights);

  had_plan := e.plan_updated_at is not null;

  delete from event_nights where event_id = p_event;
  insert into event_nights (event_id, night, stop_id, stop_name, stop_ele)
  select p_event, (n ->> 'night')::smallint, n ->> 'stop_id', n ->> 'stop_name', (n ->> 'stop_ele')::int
  from jsonb_array_elements(p_nights) n;

  update events set
    end_date = new_end,
    pace = p_pace,
    plan_days = p_days,
    plan_reasons = p_reasons,
    plan_warnings = p_warnings,
    plan_updated_at = now(),
    plan_acknowledged_at = case when p_pace = 'fast' or p_warnings > 0 then now() end,
    -- A Fast plan asks for some experience, unless the Host knowingly keeps it open.
    min_level = case when p_pace = 'fast' and p_raise_min_level and min_level = 'new' then 'some' else min_level end
  where id = p_event;

  if had_plan and has_joiners(p_event) then
    who := first_name(p_host);
    if new_end <> e.end_date then
      big := jsonb_build_array('the dates moved to ' || day_range(e.start_date, new_end)) || big;
    end if;
    if jsonb_array_length(big) > 0 then
      summary := who || ' changed the Trek Plan: '
        || (select string_agg(x, ', ') from jsonb_array_elements_text(big) x) || '.';
      perform apply_big_change(p_event, summary);
      return jsonb_build_object('kind', 'big', 'summary', summary);
    end if;
    perform notify_group(p_event, 'small_change', e.title || ' was updated',
      who || ' changed where the group sleeps. Have a look at the Trek Plan.', p_host);
    return jsonb_build_object('kind', 'small');
  end if;
  return jsonb_build_object('kind', 'none');
end;
$$;

revoke execute on function public.save_trek_plan(text, uuid, jsonb, jsonb, text, jsonb, integer, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_trek_plan(text, uuid, jsonb, jsonb, text, jsonb, integer, jsonb, boolean) to service_role;

-- A new Route makes the old plan meaningless: clear it with the pack.
create or replace function public.route_pack_off_on_new_route() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.route_key is distinct from old.route_key then
    new.route_pack := false;
    new.pace := null;
    new.plan_days := null;
    new.plan_reasons := null;
    new.plan_warnings := 0;
    new.plan_updated_at := null;
    delete from public.event_nights where event_id = new.id;
  end if;
  return new;
end;
$$;

-- Who is calling, as the database sees their token. The route-pack function
-- uses it to check the Host before saving a plan.
create function public.whoami() returns uuid
language sql stable as $$ select auth.uid() $$;

grant execute on function public.whoami() to authenticated;

-- The Trek Plan has a place for every Night. A change to the trek's length
-- (from the edit screen) is refused while there is a plan: the Host adds or
-- drops nights in the Trek Plan instead, which moves the end date with it.
-- Moving the start date keeps the length, so the plan still fits.
create function public.dates_fit_trek_plan() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.plan_updated_at is not null
     and new.route_key is not distinct from old.route_key
     and (new.end_date - new.start_date) <> (select count(*) from event_nights where event_id = new.id) then
    raise exception 'This trek has a Trek Plan for % nights. To make the trek longer or shorter, add or drop nights in the Trek Plan.',
      (select count(*) from event_nights where event_id = new.id);
  end if;
  return new;
end;
$$;

create trigger events_dates_fit_trek_plan before update of start_date, end_date on public.events
  for each row execute function public.dates_fit_trek_plan();
