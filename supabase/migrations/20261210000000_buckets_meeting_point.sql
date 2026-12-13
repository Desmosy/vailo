-- Feature pack, slice 1: the host form.
--
-- 1. The `covers` and `avatars` buckets were only declared in config.toml,
--    which the local stack reads but a hosted project does not. Uploading a
--    trek photo there failed with "Bucket not found". Create them here, with
--    the same limits as config.toml. Their policies are in the init migration.
--
-- 2. Meeting point: where and when an Event's group first gathers. Only the
--    group (the Host, members going, and the Guide) can read it, so it lives
--    in its own table rather than as a column on the public `events` row.
--    Changing it tells the group but is not a Big change.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('covers', 'covers', true, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create table public.event_meeting_points (
  event_id text primary key references public.events (id) on delete cascade,
  place text not null check (char_length(place) between 2 and 120),
  -- Free text in local time, such as "6:00 on day 1" or "the evening before".
  time_note text check (time_note is null or char_length(time_note) between 1 and 60),
  updated_at timestamptz not null default now()
);

alter table public.event_meeting_points enable row level security;

create policy "group sees the meeting point" on public.event_meeting_points for select to authenticated
  using (public.is_host(event_id) or public.is_going(event_id) or public.is_event_guide(event_id));

revoke all on public.event_meeting_points from anon, authenticated;
grant select on public.event_meeting_points to authenticated;

-- The Host sets, changes or clears the Meeting point. An empty place clears it.
create function public.set_meeting_point(p_event text, p_place text, p_time text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
  old event_meeting_points%rowtype;
  place text := nullif(btrim(coalesce(p_place, '')), '');
  time_note text := nullif(btrim(coalesce(p_time, '')), '');
begin
  select * into e from events where id = p_event for update;
  if not found then raise exception 'Trek not found'; end if;
  if e.host_id <> auth.uid() then raise exception 'Only the host can do this'; end if;
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if e.end_date < current_date then raise exception 'This trek has finished.'; end if;
  if place is not null and char_length(place) < 2 then raise exception 'Add where the group meets.'; end if;
  if char_length(place) > 120 then raise exception 'Keep the meeting point under 120 characters.'; end if;
  if char_length(time_note) > 60 then raise exception 'Keep the meeting time under 60 characters.'; end if;

  select * into old from event_meeting_points where event_id = p_event;
  if (old.place, old.time_note) is not distinct from (place, time_note) then return; end if;

  if place is null then
    delete from event_meeting_points where event_id = p_event;
  else
    insert into event_meeting_points (event_id, place, time_note) values (p_event, place, time_note)
    on conflict (event_id) do update set place = excluded.place, time_note = excluded.time_note, updated_at = now();
  end if;

  if has_joiners(p_event) then
    perform notify_group(p_event, 'small_change', e.title || ' was updated',
      case
        when place is null then first_name(auth.uid()) || ' removed the meeting point.'
        else first_name(auth.uid()) || ' set the meeting point: ' || place || coalesce(', ' || time_note, '') || '.'
      end,
      auth.uid());
  end if;
end $$;

revoke execute on function public.set_meeting_point(text, text, text) from anon, public;
grant execute on function public.set_meeting_point(text, text, text) to authenticated;

-- The trailhead used to be called "the meeting point" in change notices.
-- Re-create edit_event with only that wording changed.
do $$
declare
  src text;
begin
  select pg_get_functiondef('public.edit_event(text, jsonb)'::regprocedure) into src;
  src := replace(src, '''the meeting point (now ''', '''where the walk starts (now ''');
  execute src;
end $$;
