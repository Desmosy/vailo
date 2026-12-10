-- Feature pack, slice 5: tapping a Join Request opens a Direct message with the
-- person who asked. The notice needs to know who that is, so notifications
-- get an optional actor. Only the Join Request notice sets it for now.

alter table public.notifications add column actor_id uuid references public.profiles (id) on delete set null;

create or replace function public.join_request_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e events%rowtype;
begin
  if auth.uid() is null then return null; end if;
  select * into e from events where id = new.event_id;
  if tg_op = 'INSERT' then
    insert into notifications (user_id, kind, event_id, title, body, actor_id)
    values (e.host_id, 'request_new', e.id,
      left(first_name(new.user_id) || case when new.status = 'waitlisted' then ' joined the waitlist for ' else ' asked to join ' end || e.title, 200),
      left(coalesce(new.note, ''), 300),
      new.user_id);
  elsif new.status is distinct from old.status and new.status = 'approved' then
    perform notify(new.user_id, 'request_approved', e.id, 'You are in: ' || e.title, 'The group chat is open.');
  elsif new.status is distinct from old.status and new.status = 'declined' then
    perform notify(new.user_id, 'request_declined', e.id, 'Your request for ' || e.title || ' was declined', '');
  end if;
  return null;
end $$;
