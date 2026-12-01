-- Slice 11a: Route Packs (a trial, not launched). The map and the written
-- content for a Route, switched on by Staff for chosen Events. No payments.
--
-- The content itself lives in the `route-pack` edge function (one JSON file
-- per Route), which asks can_see_route_pack() before handing it out.

alter table public.events add column route_pack boolean not null default false;

-- Only Staff turn a Route Pack on or off. Hosts can edit their Events, so
-- stop them flipping it themselves.
create function public.route_pack_staff_only() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.route_pack and not public.is_staff() then
      new.route_pack := false;
    end if;
  elsif new.route_pack is distinct from old.route_pack and not public.is_staff()
        and current_user not in ('postgres', 'service_role', 'supabase_admin') then
    raise exception 'Only the Vailo team can turn a Route Pack on or off';
  end if;
  return new;
end;
$$;

create trigger events_route_pack_staff_only before insert or update of route_pack on public.events
  for each row execute function public.route_pack_staff_only();

-- A pack belongs to a Route: if the Host changes the Route, the pack goes off
-- and Staff decide again.
create function public.route_pack_off_on_new_route() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.route_key is distinct from old.route_key then
    new.route_pack := false;
  end if;
  return new;
end;
$$;

create trigger events_route_pack_off_on_new_route before update of route_key on public.events
  for each row execute function public.route_pack_off_on_new_route();

-- Staff switch a Route Pack on or off for one Event. Logged.
create function public.set_route_pack(p_event text, p_on boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only';
  end if;
  if not exists (select 1 from events where id = p_event and route_key is not null) then
    raise exception 'This trek does not follow a known route';
  end if;
  update events set route_pack = p_on where id = p_event;
  insert into staff_actions (staff_id, action, target_type, target_id, note)
  values (auth.uid(), case when p_on then 'route_pack_on' else 'route_pack_off' end, 'event', p_event, '');
end;
$$;

revoke execute on function public.set_route_pack(text, boolean) from public, anon;
grant execute on function public.set_route_pack(text, boolean) to authenticated;

-- Who may read an Event's Route Pack: its members who are going, its Guide
-- (through their linked account), and Staff. Only while the pack is on.
create function public.can_see_route_pack(p_event text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from events where id = p_event and route_pack and route_key is not null)
     and (
       public.is_staff()
       or exists (select 1 from memberships where event_id = p_event and user_id = auth.uid() and status = 'going')
       or exists (
         select 1 from guide_assignments a join guides g on g.id = a.guide_id
         where a.event_id = p_event and g.profile_id = auth.uid()
       )
     );
$$;

revoke execute on function public.can_see_route_pack(text) from public;
grant execute on function public.can_see_route_pack(text) to anon, authenticated;

-- For judging the trial: who opened a pack and who saved its map offline.
create table public.route_pack_uses (
  event_id text not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('opened', 'saved_offline')),
  first_at timestamptz not null default now(),
  primary key (event_id, user_id, kind)
);

alter table public.route_pack_uses enable row level security;
-- No policies: written by record_route_pack_use(), read by route_pack_trial().

create function public.record_route_pack_use(p_event text, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('opened', 'saved_offline') then
    raise exception 'Unknown kind %', p_kind;
  end if;
  if not public.can_see_route_pack(p_event) or public.is_staff() then
    return;
  end if;
  insert into route_pack_uses (event_id, user_id, kind) values (p_event, auth.uid(), p_kind)
  on conflict do nothing;
end;
$$;

revoke execute on function public.record_route_pack_use(text, text) from public, anon;
grant execute on function public.record_route_pack_use(text, text) to authenticated;

-- Staff: every Event with a Route Pack switched on, and how its group used it.
create function public.route_pack_trial()
returns table (
  event_id text,
  title text,
  route_key text,
  start_date date,
  going bigint,
  opened bigint,
  saved_offline bigint
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.route_key, e.start_date,
         (select count(*) from memberships m where m.event_id = e.id and m.status = 'going'),
         (select count(*) from route_pack_uses u where u.event_id = e.id and u.kind = 'opened'),
         (select count(*) from route_pack_uses u where u.event_id = e.id and u.kind = 'saved_offline')
  from events e
  where e.route_pack and public.is_staff()
  order by e.start_date;
$$;

revoke execute on function public.route_pack_trial() from public, anon;
grant execute on function public.route_pack_trial() to authenticated;
