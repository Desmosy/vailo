-- Fixes from a security pass over the functions people can call.
--
-- 1. withdraw_guide_offer: someone with no guide record could withdraw any guide's offer,
--    because comparing with a missing guide id gave "unknown" instead of "no".
-- 2. invite_guide: a host could overwrite the phone number of a guide someone else added,
--    and read the real one by attaching that guide to a trek of their own. Now only the
--    person who added the guide can change the number, and anyone else has to give the
--    number we already hold before the guide is attached.
-- 3. check_in_group: the same "unknown" gap in the host-or-guide check.
-- 4. strike_count and standing answered signed-out visitors.
-- 5. Posting a trek could set columns the app never sends (the id, created_at, the
--    reminder and change stamps). Only the columns of the form can be set now.

do $$
declare
  def text;
  missing constant text := 'security_fixes migration: expected text not found in ';
begin
  def := pg_get_functiondef('public.withdraw_guide_offer(bigint)'::regprocedure);
  if position('or (o.direction = ''offer'' and o.guide_id = my_guide_id())' in def) = 0 then
    raise exception '%', missing || 'withdraw_guide_offer';
  end if;
  def := replace(def, 'or (o.direction = ''offer'' and o.guide_id = my_guide_id())',
                      'or (o.direction = ''offer'' and coalesce(o.guide_id = my_guide_id(), false))');
  execute def;

  def := pg_get_functiondef('public.check_in_group(text, text)'::regprocedure);
  if position('if role not in (''host'', ''guide'') then' in def) = 0 then
    raise exception '%', missing || 'check_in_group';
  end if;
  def := replace(def, 'if role not in (''host'', ''guide'') then',
                      'if coalesce(role, '''') not in (''host'', ''guide'') then');
  execute def;

  def := pg_get_functiondef('public.invite_guide(text, text, text, text, integer, text)'::regprocedure);
  if position('    insert into guide_contacts (guide_id, phone) values (g.id, btrim(p_phone))
    on conflict (guide_id) do update set phone = excluded.phone;' in def) = 0
     or position('  if g.profile_id is null and coalesce(btrim(p_phone), '''') <> '''' then' in def) = 0 then
    raise exception '%', missing || 'invite_guide';
  end if;
  def := replace(def,
    '  if g.profile_id is null and coalesce(btrim(p_phone), '''') <> '''' then',
    '  -- A guide someone else added: show you know them by giving the number we hold.
  if g.profile_id is null and g.created_by is distinct from auth.uid() and exists (
       select 1 from guide_contacts c where c.guide_id = g.id
         and regexp_replace(c.phone, ''\D'', '''', ''g'') <> ''''
         and regexp_replace(c.phone, ''\D'', '''', ''g'') <> regexp_replace(coalesce(p_phone, ''''), ''\D'', '''', ''g'')) then
    raise exception ''That phone number does not match the one we have for this guide. Check it with the guide.'';
  end if;

  if g.profile_id is null and coalesce(btrim(p_phone), '''') <> '''' then');
  def := replace(def,
    '    on conflict (guide_id) do update set phone = excluded.phone;',
    '    on conflict (guide_id) do update set phone = excluded.phone
      where g.created_by = auth.uid() or regexp_replace(guide_contacts.phone, ''\D'', '''', ''g'') = '''';');
  execute def;
end $$;

revoke execute on function public.strike_count(uuid, uuid) from public, anon;
grant execute on function public.strike_count(uuid, uuid) to authenticated;
revoke execute on function public.standing(uuid) from public, anon;
grant execute on function public.standing(uuid) to authenticated;

revoke insert on public.events from authenticated;
grant insert (host_id, title, region, start_point, start_date, end_date, flexible_dates, difficulty,
              max_altitude_m, capacity, guide_slot, min_level, women_only, female_guide_only,
              budget_usd, description, cover_url, cover_seed, route_key)
  on public.events to authenticated;
