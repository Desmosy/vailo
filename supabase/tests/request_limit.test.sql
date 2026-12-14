-- No limit on waiting requests for launch (migration 20261214020000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email) values
  ('c0000000-0000-4000-8000-000000000051', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'host@limit.test'),
  ('c0000000-0000-4000-8000-000000000052', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cleo@limit.test');
update profiles set name = 'Cleo' where id = 'c0000000-0000-4000-8000-000000000052';
insert into profile_private (id, emergency_name, emergency_phone) values
  ('c0000000-0000-4000-8000-000000000052', 'Mum', '+44 7700 900003')
on conflict (id) do update set emergency_name = excluded.emergency_name, emergency_phone = excluded.emergency_phone;

-- Five treks from one host, on different days.
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity)
select 'lim-' || n, 'c0000000-0000-4000-8000-000000000051', 'Day hike ' || n, 'kathmandu', 'Thamel',
       current_date + 10 + n, current_date + 10 + n, 'easy', 8
from generate_series(1, 5) n;

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000052","role":"authenticated"}', true);
set local role authenticated;
select join_event('lim-' || n, '', null) from generate_series(1, 3) n;
select is(join_event('lim-4', '', null), 'pending', 'a fourth waiting request is accepted');
select is(join_event('lim-5', '', null), 'pending', 'and a fifth');
reset role;

select is((select count(*)::int from join_requests where user_id = 'c0000000-0000-4000-8000-000000000052' and status = 'pending'),
  5, 'all five are waiting');
select is((select count(*)::int from pg_trigger where tgname = 'join_requests_pending_limit'), 0, 'the limit trigger is gone');

select * from finish();
rollback;
