-- Company Reviews (migration 20261228050000). Runs with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, instance_id, aud, role, email) values
  ('f2000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mgr@cr.check'),
  ('f2000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'walker@cr.check'),
  ('f2000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@cr.check');
update profiles set name = 'Manager Person' where id = 'f2000000-0000-4000-8000-000000000001';
update profiles set name = 'Walker Person' where id = 'f2000000-0000-4000-8000-000000000002';
update profiles set name = 'Outsider Person' where id = 'f2000000-0000-4000-8000-000000000003';

insert into companies (id, slug, name, created_by) values
  ('f3000000-0000-4000-8000-000000000001', 'cr-treks', 'CR Treks', 'f2000000-0000-4000-8000-000000000001'),
  ('f3000000-0000-4000-8000-000000000002', 'other-treks', 'Other Treks', 'f2000000-0000-4000-8000-000000000001');
insert into company_managers (company_id, user_id) values ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001');

-- A trek the company posted, ended 3 days ago, with the manager as Host and one walker.
alter table events disable trigger user;
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity, company_id) values
  ('cr-trek', 'f2000000-0000-4000-8000-000000000001', 'Langtang', 'langtang', 'Syabrubesi', current_date - 8, current_date - 3, 'moderate', 6,
   'f3000000-0000-4000-8000-000000000001');
alter table events enable trigger user;
alter table memberships disable trigger user;
insert into memberships (event_id, user_id, status) values
  ('cr-trek', 'f2000000-0000-4000-8000-000000000001', 'going'),
  ('cr-trek', 'f2000000-0000-4000-8000-000000000002', 'going');
alter table memberships enable trigger user;

select is((select roles from event_companies('cr-trek') where company_id = 'f3000000-0000-4000-8000-000000000001'), array['posted'],
  'a company that posted a trek worked on it');

select set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select write_company_review('f3000000-0000-4000-8000-000000000001', 'cr-trek', true, array['Well organised', 'Fair price'], 'Great') $$,
  'someone who went reviews the company');
select throws_ok($$ select write_company_review('f3000000-0000-4000-8000-000000000001', 'cr-trek', false, '{}', '') $$,
  'You already reviewed this company for this trek.', 'once per trek');
select throws_ok($$ select write_company_review('f3000000-0000-4000-8000-000000000002', 'cr-trek', true, '{}', '') $$,
  'This company did not work on this trek.', 'only companies that worked on the trek');
select throws_ok($$ select write_company_review('f3000000-0000-4000-8000-000000000001', 'cr-trek', true, array['Made up tag'], '') $$,
  null, 'tags come from the list');
reset role;

select set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select write_company_review('f3000000-0000-4000-8000-000000000001', 'cr-trek', true, '{}', '') $$,
  'You can''t review a company you work for.', 'managers can''t review their own company');
reset role;

select set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select write_company_review('f3000000-0000-4000-8000-000000000001', 'cr-trek', true, '{}', '') $$,
  'Only people who went on this trek can review it.', 'people who weren''t on the trek can''t');
reset role;

set local role anon;
select is((select first_name from company_reviews_public('f3000000-0000-4000-8000-000000000001')), 'Walker', 'anyone sees the review, with a first name only');
reset role;
set local role authenticated;
select is((select count(*)::int from company_reviews), 0, 'the table itself is not public');
reset role;

select * from finish();
rollback;
