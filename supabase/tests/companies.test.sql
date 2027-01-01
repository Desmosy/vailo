-- Companies, company Guides, company offers and Porter Requests (migration 20261228010000).
-- Runs with `supabase test db`, rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

insert into auth.users (id, instance_id, aud, role, email) values
  ('f0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@co.check'),
  ('f0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'host@co.check'),
  ('f0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'guide@co.check'),
  ('f0000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@co.check'),
  ('f0000000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@co.check');
update profiles set name = 'Owner' where id = 'f0000000-0000-4000-8000-000000000001';
update profiles set name = 'Host' where id = 'f0000000-0000-4000-8000-000000000002';
update profiles set name = 'Guide' where id = 'f0000000-0000-4000-8000-000000000003';
update profiles set name = 'Staff', is_staff = true where id = 'f0000000-0000-4000-8000-000000000004';
update profiles set name = 'Stranger' where id = 'f0000000-0000-4000-8000-000000000005';
insert into guides (id, licence_number, name, profile_id, licence_status) values
  ('f1000000-0000-4000-8000-000000000001', 'CO-GUIDE-1', 'Guide With Account', 'f0000000-0000-4000-8000-000000000003', 'verified');
insert into events (id, host_id, title, region, start_point, start_date, end_date, difficulty, capacity) values
  ('co-trek', 'f0000000-0000-4000-8000-000000000002', 'Poon Hill', 'annapurna', 'Nayapul', current_date + 20, current_date + 24, 'easy', 6);

-- The owner makes a company.
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
create temp table co as select * from create_company('Himal Treks', 'We run treks.', '+977 14123456', 'https://himal.example', 'NTB 1/2');
grant select on co to authenticated, anon;
select is((select slug from co), 'himal-treks', 'a company gets a page address from its name');
select is((select count(*)::int from company_managers where company_id = (select id from co)), 1, 'its maker is its first manager');
select is((select registration from company_private((select id from co))), 'NTB 1/2', 'managers see the registration');

-- Guides: one without an account, one with.
select lives_ok($$ select company_add_guide((select id from co), ' co-new-2 ', 'New Guide', '+977 9812345678', 'man') $$, 'a company adds a guide by licence number');
select is((select licence_status from guides where licence_number = 'CO-NEW-2'), 'pending', 'a new licence waits for Staff to check it');
select company_add_guide((select id from co), 'CO-GUIDE-1', '', '', '');
select throws_ok($$ select company_offer_guide((select id from co), 'co-trek', 'f1000000-0000-4000-8000-000000000001') $$,
  'This guide has not confirmed they work with you yet.', 'a guide with an account must confirm first');
reset role;

select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from company_guides where company_id = (select id from co)), 1, 'the public sees only confirmed guides and guides with no account');
select throws_ok($$ select company_private((select id from co)) $$, 'Only the company''s managers can do this', 'the registration is private');
select is((select verified_at from companies where id = (select id from co)), null, 'a new company has no tick');
reset role;

select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select confirm_company((select id from co)) $$, 'the guide confirms the company');
reset role;

-- The company offers its guide; the Host accepts; the assignment remembers the company.
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
create temp table gofr as select company_offer_guide((select id from co), 'co-trek', 'f1000000-0000-4000-8000-000000000001', 300) as id;
grant select on gofr to authenticated;
select is((select direction from guide_offers where id = (select id from gofr)), 'offer', 'a company offer goes to the Host to answer');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select respond_to_guide_offer((select id from gofr), true) $$, 'the Host accepts the company''s offer');
reset role;
select is((select company_id from guide_assignments where event_id = 'co-trek'), (select id from co), 'the assignment is the company''s');

-- Porters.
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select request_porters('co-trek', 3, '') $$, 'Only the host can ask for porters', 'only the Host asks for porters');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
create temp table preq as select request_porters('co-trek', 3, 'Two big bags each') as id;
grant select on preq to authenticated;
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from porter_requests), 0, 'people who run no company don''t see Porter Requests');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from porter_requests where id = (select id from preq)), 1, 'company managers see open Porter Requests');
create temp table pofr as select company_offer_porters((select id from co), (select id from preq), 3, 'Ram', '9800000000', 15, '') as id;
grant select on pofr to authenticated;
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select contact_phone from porter_offers where id = (select id from pofr)), '9800000000', 'the Host sees who to call');
select lives_ok($$ select respond_porter_offer((select id from pofr), true) $$, 'the Host picks the offer');
select is((select status from porter_requests where id = (select id from preq)), 'filled', 'and the request is filled');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from porter_requests where id = (select id from preq)), 1, 'the company still sees the request it answered after it is filled');
reset role;

-- Manager invites: only the invited email can accept, once.
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select invite_manager((select id from co), ' Guide@CO.check ') $$, 'a manager invites someone by email');
select throws_ok($$ select invite_manager((select id from co), 'owner@co.check') $$, 'They are already a manager.', 'managers aren''t invited again');
reset role;
select is((select count(*)::int from email_outbox where to_email = 'guide@co.check' and body like '%/company/join/%'), 1, 'the invite goes out by email');
create temp table inv as select token from company_invites where email = 'guide@co.check';
grant select on inv to authenticated;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select token from company_invites $$, null, 'nobody can read invite tokens');
select is((select state from manager_invite((select token from inv))), 'ready', 'the invite page can tell a working invite');
select throws_ok($$ select accept_manager_invite((select token from inv)) $$, 'This invite is for a different email. Sign in with the email it was sent to.',
  'a forwarded invite is useless to anyone else');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select is(accept_manager_invite((select token from inv)), 'himal-treks', 'the invited person accepts');
select throws_ok($$ select accept_manager_invite((select token from inv)) $$, 'This invite was already used.', 'an invite works once');
reset role;

-- Logo, photos and social page.
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ select set_company_media((select id from co), 'http://127.0.0.1:54321/storage/v1/object/public/covers/a/1.jpg',
  '[{"url":"http://127.0.0.1:54321/storage/v1/object/public/covers/a/2.jpg","caption":"Our office"}]', 'https://instagram.com/x') $$, 'a manager adds a logo, a photo and a social page');
select lives_ok($$ select set_company_picture((select id from co), 'http://127.0.0.1:54321/storage/v1/object/public/covers/a/3.jpg') $$, 'a manager sets a profile picture');
select throws_ok($$ select set_company_picture((select id from co), 'https://evil.test/p.jpg') $$, 'Upload the picture here.', 'the profile picture must be a Synoh upload');
select throws_ok($$ select set_company_media((select id from co), 'https://evil.test/logo.png', '[]', '') $$, 'Upload the logo here.', 'logos must be Synoh uploads');
select throws_ok($$ select set_company_media((select id from co), null, '[]', 'javascript:alert(1)') $$, 'Start the social page link with https://', 'social links must be https');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select set_company_media((select id from co), null, '[]', '') $$, null, 'people who do not manage it cannot change it');
reset role;

-- Staff tick and removal.
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select staff_verify_company((select id from co), true, 'NTB licence checked');
select ok((select verified_at is not null from companies where id = (select id from co)), 'Staff give a checked company its tick');
select staff_remove_company((select id from co), true, 'fake');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from companies where id = (select id from co)), 0, 'a removed company disappears');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select company_add_guide((select id from co), 'CO-X-3', 'X Guide', '', '') $$,
  'This company was removed by Synoh.', 'and can do nothing');
reset role;

-- A company made by a Test account is hidden from real people.
insert into test_accounts (user_id) values ('f0000000-0000-4000-8000-000000000002') on conflict do nothing;
insert into companies (slug, name, created_by) values ('test-co', 'Test Co', 'f0000000-0000-4000-8000-000000000002');
set local role anon;
select is((select count(*)::int from companies where slug = 'test-co'), 0, 'signed-out visitors don''t see Test companies');
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from companies where slug = 'test-co'), 1, 'Test accounts still see them');
reset role;

-- Phones that look real, and the fields a company must fill in (migration 20261230000000).
select ok(phone_ok('+977 9812345678') and phone_ok('+977 61000000') and phone_ok('+44 7700900123'), 'real Nepali mobiles, landlines and foreign numbers pass');
select ok(not phone_ok('+977 98123') and not phone_ok('+977 98123456789012') and not phone_ok('+977 9512345678'), 'too short, too long or not a Nepali mobile prefix fails');
select ok(not phone_ok('') and not phone_ok('+1 55') and not phone_ok('call me'), 'empty, tiny or not a number fails');
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select create_company('No Phone Treks', '', '', '', 'REG 1') $$, 'Add a phone number Hosts can call.', 'a company needs a phone');
select throws_ok($$ select create_company('Bad Phone Treks', '', '+977 12', '', 'REG 1') $$,
  'That phone number does not look right. Check the country code and the number.', 'and a real one');
select throws_ok($$ select create_company('No Reg Treks', '', '+977 9812345678', '', '') $$, 'Add your registration number.', 'and its registration number');
select throws_ok($$ select register_as_guide('PH-NEW-1', 'Phone Less', '') $$, 'Add your phone number.', 'a guide adding their licence needs a phone');
select throws_ok($$ select register_as_guide('PH-NEW-1', 'Phone Less', '+977 98') $$,
  'That phone number does not look right. Check the country code and the number.', 'and a real one');
select lives_ok($$ select register_as_guide('PH-NEW-1', 'Phone Ok', '+977 9841234567') $$, 'with a real phone the licence goes in');
reset role;
select is((select phone from guide_contacts c join guides g on g.id = c.guide_id where g.licence_number = 'PH-NEW-1'), '+977 9841234567', 'and the phone is kept');
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
create temp table co2 as select * from create_company('Phone Check Treks', '', '+977 9812345670', '', 'REG 2');
select throws_ok($$ select company_add_guide((select id from co2), 'PH-NEW-2', 'New Guide', '', '') $$,
  'Add the guide''s phone number.', 'a company adding a guide new to Synoh gives their phone');
select lives_ok($$ select company_add_guide((select id from co2), 'PH-NEW-1', '', '', '') $$, 'a guide already on Synoh is added without one');
select throws_ok($$ select update_company((select id from co2), 'Phone Check Treks', '', '', '', 'REG 2') $$,
  'Add a phone number Hosts can call.', 'saving details without a phone is refused');
reset role;

select * from finish();
rollback;
