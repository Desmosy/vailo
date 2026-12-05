-- Commitment: reconfirm has a 24-hour deadline, and one person cannot hold places on
-- overlapping treks (migration 20261205090000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, instance_id, aud, role, email) values
  ('c0000000-0000-4000-8000-000000000031', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'host1@commit.test'),
  ('c0000000-0000-4000-8000-000000000032', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'host2@commit.test'),
  ('c0000000-0000-4000-8000-000000000033', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ann@commit.test'),
  ('c0000000-0000-4000-8000-000000000034', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ben@commit.test');
update profiles set name = 'Ann' where id = 'c0000000-0000-4000-8000-000000000033';
update profiles set name = 'Ben' where id = 'c0000000-0000-4000-8000-000000000034';
insert into profile_private (id, emergency_name, emergency_phone) values
  ('c0000000-0000-4000-8000-000000000033', 'Mum', '+44 7700 900001'),
  ('c0000000-0000-4000-8000-000000000034', 'Dad', '+44 7700 900002')
on conflict (id) do update set emergency_name = excluded.emergency_name, emergency_phone = excluded.emergency_phone;

-- Two treks on overlapping dates, and one that starts in two days and has sent its reconfirm ask.
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity) values
  ('cmt-a', 'c0000000-0000-4000-8000-000000000031', 'Trek A', 'langtang', 'Syabrubesi', current_date + 10, current_date + 14, 'moderate', 6),
  ('cmt-b', 'c0000000-0000-4000-8000-000000000032', 'Trek B', 'kathmandu', 'Thamel', current_date + 12, current_date + 12, 'easy', 6),
  ('cmt-c', 'c0000000-0000-4000-8000-000000000032', 'Trek C', 'kathmandu', 'Thamel', current_date + 2, current_date + 2, 'easy', 6);
update events set start_prompt_at = now() where id = 'cmt-c';

-- Ann may ask for both overlapping treks while neither has said yes.
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000033","role":"authenticated"}', true);
set local role authenticated;
select is(join_event('cmt-a', '', null), 'pending', 'asking to join one trek');
select is(join_event('cmt-b', '', null), 'pending', 'asking for an overlapping trek is fine while both are waiting');
select throws_ok($$select release_unconfirmed()$$, '42501', null, 'people cannot run the release job themselves');
select throws_ok($$select busy_on('c0000000-0000-4000-8000-000000000034', null, current_date, current_date + 30)$$, '42501', null,
  'people cannot look up when someone else is busy');
reset role;

-- Host A says yes: Ann's other request for those dates falls away.
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(format('select respond_to_request(%s, true)',
  (select id from join_requests where event_id = 'cmt-a' and user_id = 'c0000000-0000-4000-8000-000000000033')), 'the host approves');
reset role;
select is((select status from join_requests where event_id = 'cmt-b' and user_id = 'c0000000-0000-4000-8000-000000000033'),
  'withdrawn', 'being approved withdraws requests for overlapping treks');
select is((select reconfirm from memberships where event_id = 'cmt-a' and user_id = 'c0000000-0000-4000-8000-000000000033'),
  null, 'approved well ahead: no reconfirm ask yet');

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000033","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select join_event('cmt-b', '', null)$$, 'P0001',
  'You are already going on "Trek A" on these dates. Leave that trek first if you would rather join this one.',
  'cannot ask for a trek that overlaps one you are going on');
select throws_ok($$insert into events (host_id, title, region, start_point, start_date, end_date, difficulty)
  values ('c0000000-0000-4000-8000-000000000033', 'My own hike', 'kathmandu', 'Thamel', current_date + 14, current_date + 15, 'easy')$$, 'P0001',
  'You are already going on "Trek A" on these dates. Pick other dates or leave that trek first.',
  'cannot host a trek that overlaps one you are going on');
reset role;

-- Ben is approved two days before the start: he is asked to reconfirm straight away.
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000034","role":"authenticated"}', true);
set local role authenticated;
select is(join_event('cmt-c', '', null), 'pending', 'asking to join a trek that starts soon');
reset role;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000032","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(format('select respond_to_request(%s, true)',
  (select id from join_requests where event_id = 'cmt-c' and user_id = 'c0000000-0000-4000-8000-000000000034')), 'the host approves late');
reset role;
select is((select reconfirm from memberships where event_id = 'cmt-c' and user_id = 'c0000000-0000-4000-8000-000000000034'),
  'needed', 'someone approved in the last 3 days is asked to reconfirm');

-- 23 hours on he still has his place. After 24 it is released, with no strike.
update memberships set reconfirm_asked_at = now() - interval '23 hours' where event_id = 'cmt-c' and user_id = 'c0000000-0000-4000-8000-000000000034';
select release_unconfirmed();
update memberships set reconfirm_asked_at = now() - interval '25 hours'
  where event_id = 'cmt-c' and user_id = 'c0000000-0000-4000-8000-000000000034' and status = 'going';
select release_unconfirmed();
select is((select status from memberships where event_id = 'cmt-c' and user_id = 'c0000000-0000-4000-8000-000000000034'),
  'left', 'a place nobody reconfirmed in 24 hours is released');
select is(
  (select count(*)::int from strikes where user_id = 'c0000000-0000-4000-8000-000000000034') * 10
    + (profile_record('c0000000-0000-4000-8000-000000000034')->>'drop_outs')::int,
  1, 'the release is no strike, but shows on the record as a place given up');

-- Host invites: Ben is invited to Trek A and joins in one step, with no request.
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000033","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select invite_member('cmt-a', 'c0000000-0000-4000-8000-000000000034')$$, 'P0001', 'Only the host can do this',
  'a member cannot invite people');
reset role;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000031","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select invite_member('cmt-a', 'c0000000-0000-4000-8000-000000000034')$$, 'the host invites someone');
select throws_ok($$select invite_member('cmt-a', 'c0000000-0000-4000-8000-000000000033')$$, 'P0001', 'This person is already in the group',
  'someone in the group cannot be invited');
reset role;
select is((select count(*)::int from notifications where user_id = 'c0000000-0000-4000-8000-000000000034' and kind = 'invited'), 1,
  'the invited person is told');
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000034","role":"authenticated"}', true);
set local role authenticated;
select is(join_event('cmt-a', '', null), 'going', 'an invited person joins straight away');
reset role;

-- Signed-out visitors can still load a trek with its invites, and see none of them.
insert into member_invites (event_id, user_id, invited_by) values ('cmt-a', 'a0000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000031');
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from member_invites), 0, 'signed-out visitors can read the table and see no invites');
reset role;

select * from finish();
rollback;
