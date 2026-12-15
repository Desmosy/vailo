-- Staff dashboard: Overview, People, Treks, Last seen and Test accounts
-- (migration 20261215000000). Runs with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, instance_id, aud, role, email) values
  ('d0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'boss@dash.check'),
  ('d0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rita@dash.check'),
  ('d0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tess@example.com');
update profiles set name = 'Boss', is_staff = true where id = 'd0000000-0000-4000-8000-000000000001';
update profiles set name = 'Rita Dashcheck' where id = 'd0000000-0000-4000-8000-000000000002';
update profiles set name = 'Tess Dashcheck' where id = 'd0000000-0000-4000-8000-000000000003';
-- Made after the migration, so mark by hand the way the migration marks seed accounts.
insert into test_accounts (user_id) values ('d0000000-0000-4000-8000-000000000003');

insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity) values
  ('dash-real', 'd0000000-0000-4000-8000-000000000002', 'Real trek', 'langtang', 'Syabrubesi', current_date + 20, current_date + 25, 'moderate', 4),
  ('dash-test', 'd0000000-0000-4000-8000-000000000003', 'Test trek', 'langtang', 'Syabrubesi', current_date + 20, current_date + 25, 'moderate', 4);

-- Seed accounts were marked by the migration.
select ok((select count(*) from test_accounts t join auth.users u on u.id = t.user_id where u.email like '%@sathi.test') > 0,
  'seed accounts are marked as Test accounts');

-- Nobody but Staff gets anything.
select set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok('select staff_overview()', 'Only staff can do this', 'a person who is not Staff cannot read the Overview');
select throws_ok('select * from staff_people()', 'Only staff can do this', 'nor the People list');
select throws_ok('select * from staff_treks()', 'Only staff can do this', 'nor the Treks list');
select throws_ok('select count(*) from last_seen', 'permission denied for table last_seen', 'Last seen cannot be read directly');

-- Last seen: written once, then not again within 15 minutes.
select touch_last_seen();
reset role;
select is((select count(*)::int from last_seen where user_id = 'd0000000-0000-4000-8000-000000000002'), 1, 'opening the app records Last seen');
update last_seen set seen_at = now() - interval '5 minutes' where user_id = 'd0000000-0000-4000-8000-000000000002';
set local role authenticated;
select touch_last_seen();
reset role;
select ok((select seen_at < now() - interval '4 minutes' from last_seen where user_id = 'd0000000-0000-4000-8000-000000000002'),
  'a second open within 15 minutes writes nothing');

-- Staff.
select set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

select ok((select count(*) from staff_people('Dashcheck')) = 1, 'People leaves out Test accounts');
select ok((select count(*) from staff_people('Dashcheck', p_include_test => true)) = 2, 'and shows them when asked');
select is((select email from staff_people('rita@dash')), 'rita@dash.check', 'People searches by email');
select is((select count(*)::int from staff_people('Boss')), 0, 'Staff are left out by default');
select is((select count(*)::int from staff_people('Rita Dashcheck', p_active => true)), 1, 'the Active filter uses Last seen');

select is((select count(*)::int from staff_treks() where id like 'dash-%'), 1, 'Treks leaves out a Test account''s Event');
select is((select phase from staff_treks('upcoming') where id = 'dash-real'), 'upcoming', 'an Event in the future is upcoming');

select ok((staff_overview() -> 'growth' ->> 'active_7')::int >= 1, 'the Overview counts Active people');

select staff_mark_test('d0000000-0000-4000-8000-000000000002', true, 'our own phone');
select staff_log_people_search('rita');
reset role;
select ok(exists (select 1 from test_accounts where user_id = 'd0000000-0000-4000-8000-000000000002'), 'Staff can mark a Test account');
select is((select count(*)::int from staff_actions where staff_id = 'd0000000-0000-4000-8000-000000000001'
  and action in ('marked_test', 'people_searched')), 2, 'marking and searching are both logged');

select * from finish();
rollback;
