-- Cancellation grace: a Host who cancels within 24 hours of posting an Event
-- gets no Strike, and the cancellation is not shown on their profile.

-- Plain epoch arithmetic so the column can be generated (timestamptz + interval is not immutable).
alter table public.events
  add column cancelled_in_grace boolean generated always as (
    status = 'cancelled' and cancelled_at is not null
    and extract(epoch from (cancelled_at - created_at)) <= 86400
  ) stored;

create or replace function public.cancel_strike() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status = 'open' and auth.uid() is not null
     and now() > new.created_at + interval '24 hours'
     and new.start_date - current_date <= 7 and has_joiners(new.id) then
    insert into strikes (user_id, event_id, reason, created_by)
    values (new.host_id, new.id, 'late_cancel', auth.uid())
    on conflict do nothing;
  end if;
  return null;
end $$;
