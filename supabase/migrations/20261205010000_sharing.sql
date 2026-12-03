-- Slice 10: sharing. Short links, and counting what each one brings in.
--
-- A shared link is /s/<code>, served by the `share` edge function. Each code
-- stands for one Event, one sharer (or nobody, if they were signed out) and
-- one channel, so the short link printed on a Story Card still tells us who
-- shared it and where. The function records a 'visit' (it runs with the
-- service role) and sends the person to /t/<event>?via=<code>. The app keeps
-- the code and records a 'signup' or 'join_request' through
-- record_share_hit() when that person goes on to do it. Only Staff see counts.

create table public.share_links (
  code text primary key check (code ~ '^[a-z0-9]{7}$'),
  event_id text not null references public.events (id) on delete cascade,
  sharer_id uuid references public.profiles (id) on delete cascade,
  channel text not null check (channel in ('ig_story', 'fb_story', 'fb_group', 'link', 'other')),
  created_at timestamptz not null default now(),
  unique nulls not distinct (event_id, sharer_id, channel)
);

alter table public.share_links enable row level security;
-- No policies: links are made through share_link() and read by the function.

create table public.share_hits (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('visit', 'signup', 'join_request')),
  code text not null references public.share_links (code) on delete cascade,
  -- Who signed up or asked to join. Null for visits.
  user_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'visit') = (user_id is null))
);

-- One sign-up and one Join Request per person per link. Visits are not
-- de-duplicated: they are a rough count.
create unique index share_hits_once on public.share_hits (kind, code, user_id) where user_id is not null;
create index share_hits_code_idx on public.share_hits (code);

alter table public.share_hits enable row level security;
-- No policies: written by the function and record_share_hit(), read by share_totals().

-- The signed-in (or signed-out) person's link for an Event on a channel. The
-- same person, Event and channel always get the same code.
create function public.share_link(p_event text, p_channel text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  found_code text;
  alphabet constant text := 'abcdefghijkmnpqrstuvwxyz23456789';
  attempt int := 0;
begin
  if p_channel not in ('ig_story', 'fb_story', 'fb_group', 'link', 'other') then
    raise exception 'Unknown channel %', p_channel;
  end if;
  if not exists (select 1 from events where id = p_event and status = 'open' and start_date > current_date) then
    raise exception 'This trek can no longer be shared';
  end if;

  select code into found_code from share_links
  where event_id = p_event and sharer_id is not distinct from me and channel = p_channel;
  if found_code is not null then
    return found_code;
  end if;

  loop
    found_code := (
      select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      from generate_series(1, 7)
    );
    begin
      insert into share_links (code, event_id, sharer_id, channel) values (found_code, p_event, me, p_channel);
      return found_code;
    exception
      when unique_violation then
        -- Either the code is taken (try another) or a second tab made this link.
        select code into found_code from share_links
        where event_id = p_event and sharer_id is not distinct from me and channel = p_channel;
        if found_code is not null then
          return found_code;
        end if;
        attempt := attempt + 1;
        if attempt > 5 then
          raise;
        end if;
    end;
  end loop;
end;
$$;

revoke execute on function public.share_link(text, text) from public;
grant execute on function public.share_link(text, text) to anon, authenticated;

-- Record that the signed-in person signed up or asked to join after following
-- a shared link. Following your own link doesn't count. A 'signup' only counts
-- for an account made in the last day, and a 'join_request' only if the person
-- really asked to join that link's Event.
create function public.record_share_hit(p_kind text, p_code text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  link share_links;
begin
  if me is null then
    raise exception 'Sign in first';
  end if;
  if p_kind not in ('signup', 'join_request') then
    raise exception 'Unknown kind %', p_kind;
  end if;
  select * into link from share_links where code = p_code;
  if link.code is null or link.sharer_id is not distinct from me then
    return;
  end if;
  if p_kind = 'signup' and not exists (
    select 1 from profiles where id = me and created_at > now() - interval '1 day'
  ) then
    return;
  end if;
  if p_kind = 'join_request' and not exists (
    select 1 from join_requests where event_id = link.event_id and user_id = me
    union all
    select 1 from memberships where event_id = link.event_id and user_id = me
  ) then
    return;
  end if;

  insert into share_hits (kind, code, user_id) values (p_kind, p_code, me) on conflict do nothing;
end;
$$;

revoke execute on function public.record_share_hit(text, text) from public, anon;
grant execute on function public.record_share_hit(text, text) to authenticated;

-- Totals for the staff area: one row per sharer and channel.
create function public.share_totals()
returns table (
  sharer_id uuid,
  sharer_name text,
  channel text,
  links bigint,
  visits bigint,
  signups bigint,
  join_requests bigint,
  last_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select l.sharer_id, p.name, l.channel,
         count(distinct l.code),
         count(h.id) filter (where h.kind = 'visit'),
         count(h.id) filter (where h.kind = 'signup'),
         count(h.id) filter (where h.kind = 'join_request'),
         max(coalesce(h.created_at, l.created_at))
  from share_links l
  left join share_hits h on h.code = l.code
  left join profiles p on p.id = l.sharer_id
  where public.is_staff()
  group by l.sharer_id, p.name, l.channel
  order by 7 desc, 5 desc;
$$;

revoke execute on function public.share_totals() from public, anon;
grant execute on function public.share_totals() to authenticated;
