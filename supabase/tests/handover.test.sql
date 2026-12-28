-- Test Events and handover drafts (migration 20261228000000).
-- Runs with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, instance_id, aud, role, email) values
  ('e0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@handover.check'),
  ('e0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'org@handover.check'),
  ('e0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tess@handover.check'),
  ('e0000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@handover.check');
update profiles set name = 'Staffer', is_staff = true where id = 'e0000000-0000-4000-8000-000000000001';
update profiles set name = 'Organiser' where id = 'e0000000-0000-4000-8000-000000000002';
update profiles set name = 'Tess' where id = 'e0000000-0000-4000-8000-000000000003';
update profiles set name = 'Other' where id = 'e0000000-0000-4000-8000-000000000004';
insert into test_accounts (user_id) values ('e0000000-0000-4000-8000-000000000003');
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity) values
  ('ho-test', 'e0000000-0000-4000-8000-000000000003', 'Placeholder trek', 'langtang', 'Syabrubesi', current_date + 20, current_date + 25, 'moderate', 4);

-- Test Events
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from events where id = 'ho-test'), 0, 'a real person cannot see a Test Event');
select throws_ok($$ insert into join_requests (event_id, user_id, status) values ('ho-test', 'e0000000-0000-4000-8000-000000000004', 'pending') $$,
  'Trek not found', 'nor ask to join it');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select is((select count(*)::int from events where id = 'ho-test'), 0, 'nor can a signed-out visitor');
reset role;
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from events where id = 'ho-test'), 1, 'Staff can see a Test Event');
reset role;
select ok(event_is_test('ho-test'), 'the share function can tell a Test Event');

-- Drafts: only Staff.
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select staff_save_draft(null, 'Ram', '{"title":"Mardi Himal","start_date":"2099-01-10","end_date":"2099-01-15"}', null) $$,
  'Only staff can do this', 'only Staff can make a draft');
reset role;

select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
create temp table d as
  select staff_save_draft(null, 'Organiser from the Mardi Facebook group',
    jsonb_build_object('title', 'Mardi Himal', 'region', 'annapurna', 'start_point', 'Kande', 'difficulty', 'moderate',
      'start_date', (current_date + 30)::text, 'end_date', (current_date + 35)::text, 'capacity', 6, 'host_id', 'e0000000-0000-4000-8000-000000000001'),
    null) as id;
select ok(not ((select fields from event_drafts where id = (select id from d)) ? 'host_id'), 'a draft never carries a Host');
select ok((select expires_at <= now() + interval '14 days' from event_drafts where id = (select id from d)), 'the link lasts 14 days at most');
reset role;

create temp table tok as select token from event_drafts where id = (select id from d);
grant select on d, tok to anon, authenticated;

select set_config('request.jwt.claims', '', true);
set local role anon;
select is(draft_for_claim((select token from tok)) ->> 'state', 'ready', 'anyone with the link can see the trek to claim');
select is(draft_for_claim('nope') ->> 'state', 'missing', 'a wrong link shows nothing');
select is((select count(*)::int from event_drafts), 0, 'drafts themselves are private');
reset role;

-- The organiser posts it, then claims it.
select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select claim_draft((select token from tok), 'ho-test') $$, 'Post the trek first.', 'a trek must be posted by the organiser to claim');
reset role;
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity) values
  ('ho-real', 'e0000000-0000-4000-8000-000000000002', 'Mardi Himal', 'annapurna', 'Kande', current_date + 30, current_date + 35, 'moderate', 6);
set local role authenticated;
select lives_ok($$ select claim_draft((select token from tok), 'ho-real') $$, 'the organiser claims the posted trek');
select is(draft_for_claim((select token from tok)) ->> 'state', 'claimed', 'the link works only once');
reset role;
select is((select event_id from event_drafts where id = (select id from d)), 'ho-real', 'Staff can see which trek the draft became');

select set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select staff_delete_draft((select id from d)) $$, 'A claimed trek''s record is kept.', 'a claimed draft is kept');
reset role;

select * from finish();
rollback;
