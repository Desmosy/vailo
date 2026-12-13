-- A place is only released if the person had a fair chance to answer.
--
-- The deadline is 24 hours after the ask, or midnight in Nepal on departure day if that
-- comes first. So a host who makes a big change late the night before could cost everyone
-- their place while they sleep. Now a place is released only when the person had at least
-- 12 hours between the ask and the deadline. With less than that they stay in the group,
-- and can still reconfirm until that midnight.
do $$
declare
  def text;
  missing constant text := 'fair reconfirm window migration: expected text not found in ';
begin
  def := pg_get_functiondef('public.release_unconfirmed()'::regprocedure);
  if position('and e.start_date >= current_date' in def) = 0 then
    raise exception '%', missing || 'release_unconfirmed';
  end if;
  def := replace(def, 'and e.start_date >= current_date',
    'and e.start_date >= current_date' || chr(10) ||
    '      and confirmation_due(m.reconfirm_asked_at, e.start_date) - m.reconfirm_asked_at >= interval ''12 hours''');
  execute def;
end $$;
