-- Three fixes from reviewing the #35 migrations. Each is a small edit to an existing
-- function, done in place so the rest of the body and its Nepal time setting stay as they are.
--
-- 1. Unconfirmed places are released up to and on departure day, never after. Without this,
--    an old unanswered ask on a trek that has started or finished would drop the person from
--    the group, with a notice, a drop-out on their record and no right to review.
-- 2. The notice about a new meeting point no longer says where it is. The notice goes to the
--    whole group, including a guide whose licence is not checked yet, and they may not see
--    the meeting point itself.
-- 3. An emergency contact's status link works until the day after the trek ends, the same day
--    check-ins close. Before, it stopped on the last day, so a late "down safe" was hidden.
do $$
declare
  def text;
  missing constant text := 'review fixes migration: expected text not found in ';
begin
  def := pg_get_functiondef('public.release_unconfirmed()'::regprocedure);
  if position('order by e.id, m.user_id for update of e, m skip locked' in def) = 0 then
    raise exception '%', missing || 'release_unconfirmed';
  end if;
  def := replace(def, 'order by e.id, m.user_id for update of e, m skip locked',
    'and e.start_date >= current_date' || chr(10) || '    order by e.id, m.user_id for update of e, m skip locked');
  execute def;

  def := pg_get_functiondef('public.set_meeting_point(text, text, text)'::regprocedure);
  if position(' set the meeting point: '' || place || coalesce('', '' || time_note, '''') || ''.''' in def) = 0 then
    raise exception '%', missing || 'set_meeting_point';
  end if;
  def := replace(def, ' set the meeting point: '' || place || coalesce('', '' || time_note, '''') || ''.''',
    ' set the meeting point. Open the trek to see it.''');
  execute def;

  def := pg_get_functiondef('public.status_by_token(text)'::regprocedure);
  if position('current_date <= e.end_date' in def) = 0 then
    raise exception '%', missing || 'status_by_token';
  end if;
  def := replace(def, 'current_date <= e.end_date', 'current_date <= e.end_date + 1');
  execute def;
end $$;
