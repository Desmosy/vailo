-- Feature pack, slice 7: the Guide directory (migration 20261210030000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.
-- Seed: Pasang (guide b...01) is account a...01 with a checked licence.

begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

select is((select count(*)::int from guide_directory()), 0, 'nobody is listed until they opt in');

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select set_guide_listing(true, array['everest'], array['Nepali', 'English', ' '], 'Twelve seasons in the Khumbu.')$$,
  'a guide with a checked licence lists themselves');
reset role;

set local role anon;
select is((select name from guide_directory()), 'Pasang Sherpa', 'signed-out visitors see the listing');
select is((select languages from guide_directory()), array['English', 'Nepali'], 'blank languages are dropped');
reset role;

select throws_ok($$select set_guide_listing(true, array['atlantis'], '{}', '')$$, '23514', null, 'regions must be known regions');

-- Suspended guides drop out.
update guides set suspended_at = now() where id = 'b0000000-0000-4000-8000-000000000001';
select is((select count(*)::int from guide_directory()), 0, 'a suspended guide is not listed');

-- Someone who is not a guide cannot list themselves.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select set_guide_listing(true, '{}', '{}', '')$$, 'P0001', 'Add your guide licence first.', 'only guides can be listed');
reset role;

select * from finish();
rollback;
