-- Accepting the terms at sign-up (migration 20261205040000_terms_accepted.sql).
-- Runs against the seed data with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values ('c0000000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'newbie@terms.test', '{"name":"Newbie"}');

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select accept_terms()$$, 'a new account can accept the terms');
reset role;
select ok((select terms_accepted_at from profile_private where id = 'c0000000-0000-4000-8000-000000000011') is not null,
  'the time is saved');

-- Accepting again keeps the first time.
update profile_private set terms_accepted_at = '2026-12-01 10:00+00' where id = 'c0000000-0000-4000-8000-000000000011';
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
set local role authenticated;
select accept_terms();
reset role;
select is((select terms_accepted_at from profile_private where id = 'c0000000-0000-4000-8000-000000000011'),
  '2026-12-01 10:00+00'::timestamptz, 'accepting again keeps the first time');

-- Other private details saved later don't touch it.
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
set local role authenticated;
insert into profile_private (id, gender, is_local) values ('c0000000-0000-4000-8000-000000000011', 'woman', false)
on conflict (id) do update set gender = excluded.gender, is_local = excluded.is_local;
reset role;
select is((select terms_accepted_at from profile_private where id = 'c0000000-0000-4000-8000-000000000011'),
  '2026-12-01 10:00+00'::timestamptz, 'saving other private details keeps it');

select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$select accept_terms()$$, '42501', null, 'signed-out visitors can''t call it');
reset role;

select * from finish();
rollback;
