-- Launch: no limit on how many requests one person has waiting.
--
-- Three at a time was too tight with many new treks and hosts who answer slowly.
-- The limit lived in two places: the join_requests_pending_limit trigger and a
-- check inside join_event. Both go. pending_request_limit() stays, so the limit
-- can come back by recreating the trigger:
--   create trigger join_requests_pending_limit
--     before insert or update of status on public.join_requests
--     for each row execute function public.pending_request_limit();

drop trigger if exists join_requests_pending_limit on public.join_requests;

-- join_event is changed in place, so the rest of its body and its Nepal time
-- setting stay as they are.
do $$
declare
  def text;
  old_check constant text :=
    '    select count(*) into pending_count from join_requests' || chr(10) ||
    '    where user_id = auth.uid() and status = ''pending'';' || chr(10) ||
    '    if pending_count >= 3 then' || chr(10) ||
    '      raise exception ''You already have 3 requests waiting for an answer. Withdraw one or wait for a reply.'';' || chr(10) ||
    '    end if;' || chr(10);
begin
  def := pg_get_functiondef('public.join_event(text, text, text)'::regprocedure);
  if position(old_check in def) = 0 then
    raise exception 'no pending request limit migration: expected text not found in join_event';
  end if;
  execute replace(def, old_check, '');
end $$;
