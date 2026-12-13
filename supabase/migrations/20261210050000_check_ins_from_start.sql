-- Check-ins open on the trek's first day, not the day before: before the
-- start there is nothing to check in about. They still close the day after it ends.
create or replace function public.check_in_window(e events) returns void
language plpgsql stable as $$
begin
  if e.status <> 'open' then raise exception 'This trek was cancelled'; end if;
  if current_date < e.start_date or current_date > e.end_date + 1 then
    raise exception 'Check-ins open on the first day of the trek and close the day after it ends.';
  end if;
end $$;
