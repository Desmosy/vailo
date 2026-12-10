-- Check-ins open on a trek's first day, not the day before (migration 20261210050000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.
-- ebc12day: host ...01.

begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

update events set start_date = current_date + 1, end_date = current_date + 8 where id = 'ebc12day';
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select check_in('ebc12day')$$, 'P0001',
  'Check-ins open on the first day of the trek and close the day after it ends.',
  'the day before the start, check-ins are still closed');
reset role;

update events set start_date = current_date, end_date = current_date + 7 where id = 'ebc12day';
set local role authenticated;
select lives_ok($$select check_in('ebc12day')$$, 'on the first day, the host can check in');
reset role;

update events set start_date = current_date - 9, end_date = current_date - 2 where id = 'ebc12day';
set local role authenticated;
select throws_ok($$select check_in('ebc12day')$$, 'P0001', null, 'two days after the end, check-ins are closed');
reset role;

select * from finish();
rollback;
