-- Feature pack, slice 4: Follow (migration 20261210010000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.
-- Seed genders: ...02 woman, ...03 man, ...05 woman.

begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- 02 and 03 follow 05.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$insert into follows (follower_id, followee_id) values ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000005')$$,
  'a person follows someone');
select throws_ok($$insert into follows (follower_id, followee_id) values ('a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000005')$$,
  '42501', null, 'nobody can follow on someone else''s behalf');
reset role;

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
insert into follows (follower_id, followee_id) values ('a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000005');
select is((select followers from follow_counts('a0000000-0000-4000-8000-000000000005')), 2, 'follower count');
reset role;

-- 05 hosts an open Event: both followers hear. A Women-only Event: only the woman.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
insert into events (host_id, title, region, start_point, start_date, end_date, difficulty)
values ('a0000000-0000-4000-8000-000000000005', 'Follow test open', 'kathmandu', 'Budhanilkantha', current_date + 50, current_date + 50, 'easy');
insert into events (host_id, title, region, start_point, start_date, end_date, difficulty, women_only)
values ('a0000000-0000-4000-8000-000000000005', 'Follow test women', 'kathmandu', 'Budhanilkantha', current_date + 60, current_date + 60, 'easy', true);
reset role;

select set_eq($$select user_id::text from notifications where kind = 'followed_hosts' and title like '%Follow test open'$$,
  array['a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003'], 'every follower hears about an open Event');
select set_eq($$select user_id::text from notifications where kind = 'followed_hosts' and title like '%Follow test women'$$,
  array['a0000000-0000-4000-8000-000000000002'], 'only women hear about a Women-only Event');

-- A block removes the Follow and stops a new one.
insert into blocks (blocker_id, blocked_id) values ('a0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000003');
select is((select count(*)::int from follows where follower_id = 'a0000000-0000-4000-8000-000000000003'), 0, 'a block removes the Follow');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$insert into follows (follower_id, followee_id) values ('a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000005')$$,
  '42501', null, 'a blocked person cannot follow again');
reset role;

-- Unfollow; signed-out visitors see nothing.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
delete from follows where follower_id = 'a0000000-0000-4000-8000-000000000002';
select is((select count(*)::int from follows where follower_id = 'a0000000-0000-4000-8000-000000000002'), 0, 'a person unfollows');
reset role;
set local role anon;
select throws_ok($$select * from follows$$, '42501', null, 'signed-out visitors cannot read follows');
reset role;

select * from finish();
rollback;
