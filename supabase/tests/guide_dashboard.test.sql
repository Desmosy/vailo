-- The Guide dashboard: portfolio, free dates, treks that fit, the daily notice and
-- the directory filter (migration 20261230010000). Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, instance_id, aud, role, email) values
  ('e9000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'gwoman@gd.check'),
  ('e9000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'gman@gd.check'),
  ('e9000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'host@gd.check');
update profiles set name = 'Dawa' where id = 'e9000000-0000-4000-8000-000000000001';
update profiles set name = 'Ram' where id = 'e9000000-0000-4000-8000-000000000002';
update profiles set name = 'Host' where id = 'e9000000-0000-4000-8000-000000000003';
insert into profile_private (id, gender) values ('e9000000-0000-4000-8000-000000000003', 'woman')
  on conflict (id) do update set gender = 'woman';
insert into guides (id, licence_number, name, gender, profile_id, licence_status, regions, listed) values
  ('e9100000-0000-4000-8000-000000000001', 'GD-W-1', 'Dawa', 'woman', 'e9000000-0000-4000-8000-000000000001', 'verified', '{annapurna}', true),
  ('e9100000-0000-4000-8000-000000000002', 'GD-M-1', 'Ram', 'man', 'e9000000-0000-4000-8000-000000000002', 'verified', '{}', true);
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity, max_altitude_m, route_key, female_guide_only, guide_slot, women_only) values
  ('gd-abc', 'e9000000-0000-4000-8000-000000000003', 'ABC', 'annapurna', 'Pokhara', current_date + 20, current_date + 28, 'moderate', 6, 4130, 'abc', false, 'open', false),
  ('gd-poon', 'e9000000-0000-4000-8000-000000000003', 'Poon Hill', 'annapurna', 'Nayapul', current_date + 40, current_date + 43, 'easy', 6, 3210, 'poon-hill', true, 'open', true),
  ('gd-ebc', 'e9000000-0000-4000-8000-000000000003', 'EBC', 'everest', 'Lukla', current_date + 20, current_date + 32, 'hard', 6, 5364, 'ebc', false, 'open', false),
  ('gd-noguide', 'e9000000-0000-4000-8000-000000000003', 'No guide', 'annapurna', 'Pokhara', current_date + 20, current_date + 24, 'easy', 6, 3000, null, false, 'none', false);

-- Dawa: a woman guiding in Annapurna, no altitude or dates set yet.
select set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(event_id order by event_id) from guide_matches() where event_id like 'gd-%'), array['gd-abc', 'gd-poon'],
  'with no dates set: treks in their regions that ask for a guide');
select lives_ok($$ select set_guide_portfolio(array['poon-hill'], 3500, 8, array['First aid', ' ', 'First aid'], 30) $$, 'a guide fills in their portfolio');
select is((select certificates from guides where id = 'e9100000-0000-4000-8000-000000000001'), array['First aid'], 'blank and repeated certificates are dropped');
select is((select array_agg(event_id) from guide_matches() where event_id like 'gd-%'), array['gd-poon'], 'treks above their highest altitude drop out');
select throws_ok($$ select set_guide_portfolio('{}', 9000, null, '{}', null) $$, 'Give your highest altitude in metres, between 1000 and 8849.', 'altitude must be real');
select lives_ok($$ select set_guide_portfolio(array['poon-hill'], 5000, 8, array['First aid'], 30) $$, 'raising it back');
select is((select array_agg(event_id) from guide_matches() where event_id like 'gd-%'), array['gd-poon', 'gd-abc'], 'routes they know come first');

-- Free dates.
select lives_ok($$ select add_guide_free_dates(current_date + 35, current_date + 50) $$, 'a guide adds dates they are free');
select is((select array_agg(event_id) from guide_matches() where event_id like 'gd-%'), array['gd-poon'], 'with dates set, only treks inside them');
select throws_ok($$ select add_guide_free_dates(current_date - 10, current_date - 5) $$, 'Those dates are in the past.', 'not in the past');
select is((select count(*)::int from guide_free_dates), 1, 'a guide sees their own free dates');
reset role;

-- Ram: a man, any region, no dates.
select set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(event_id order by event_id) from guide_matches() where event_id like 'gd-%'), array['gd-abc', 'gd-ebc'],
  'woman-guide treks never show to men; no regions set means every region');
select is((select count(*)::int from guide_free_dates), 0, 'nobody else''s free dates are visible');
select throws_ok($$ select send_guide_match_digest() $$, '42501', null, 'guides cannot send the daily notice themselves');
reset role;

-- Ram is booked on ABC: overlapping treks drop out.
insert into guide_assignments (event_id, guide_id) values ('gd-abc', 'e9100000-0000-4000-8000-000000000002');
update events set guide_slot = 'filled' where id = 'gd-abc';
select is((select array_agg(event_id) from guide_matches_for('e9100000-0000-4000-8000-000000000002') where event_id like 'gd-%'), null::text[],
  'a trek on the same days as one they guide drops out');

-- The daily notice: once per new trek.
select is(send_guide_match_digest() >= 1, true, 'the daily notice goes out');
select is((select title from notifications where user_id = 'e9000000-0000-4000-8000-000000000001' and kind = 'guide_matches'),
  '1 new trek looking for a guide fits you', 'with the number of new treks');
select send_guide_match_digest();
select is((select count(*)::int from notifications where user_id = 'e9000000-0000-4000-8000-000000000001' and kind = 'guide_matches'), 1,
  'and not again for the same trek');

-- The directory filter: only guides free on the dates, and Hosts never see the dates.
set local role anon;
select is((select count(*)::int from guide_directory()), 2, 'without dates every listed guide shows');
select is((select array_agg(name) from guide_directory(current_date + 40, current_date + 43)), array['Dawa'], 'with dates only guides free on them');
select is((select routes from guide_directory() where name = 'Dawa'), array['poon-hill'], 'the directory shows the portfolio');
select throws_ok($$ select count(*) from guide_free_dates $$, '42501', null, 'signed-out visitors cannot read free dates');
reset role;

select * from finish();
rollback;
