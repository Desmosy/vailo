-- Trek emails and Staff emails (migration 20261205030000_trek_emails.sql).
-- Runs against the seed data with `supabase test db`, rolled back at the end.
--
-- Seed: Jules ...08 (jules@sathi.test, hosts abc-share), Aiko ...04
-- (aiko@sathi.test, pending on mardi as request 2, host ...05),
-- Synoh Team ...09 is Staff (team@sathi.test).

begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

delete from email_outbox;

-- Trek emails ------------------------------------------------------------------
select notify('a0000000-0000-4000-8000-000000000008', 'request_new', 'abc-share', 'Maya asked to join ABC', 'She has done 3 treks.');
select is((select count(*)::int from email_outbox where kind = 'notice' and to_email = 'jules@sathi.test'), 1,
  'a join request emails the host');
select ok((select body from email_outbox where to_email = 'jules@sathi.test') like '%/t/abc-share%',
  'the email links to the trek');
select ok((select body from email_outbox where to_email = 'jules@sathi.test') like '%72 hours%',
  'the host is told requests run out');
select ok((select body from email_outbox where to_email = 'jules@sathi.test') like '%/profile%',
  'the email says where to turn emails off');
select is((select subject from email_outbox where to_email = 'jules@sathi.test'), 'Maya asked to join ABC',
  'the subject is the notification title');

select notify('a0000000-0000-4000-8000-000000000008', 'small_change', 'abc-share', 'Meeting point moved', '');
select notify('a0000000-0000-4000-8000-000000000008', 'review_due', 'abc-share', 'How was ABC?', '');
select is((select count(*)::int from email_outbox where to_email = 'jules@sathi.test'), 1,
  'other notifications stay in the app');

insert into profile_private (id, email_updates) values ('a0000000-0000-4000-8000-000000000008', false)
on conflict (id) do update set email_updates = false;
select notify('a0000000-0000-4000-8000-000000000008', 'cancelled', 'abc-share', 'ABC was cancelled', '');
select is((select count(*)::int from email_outbox where to_email = 'jules@sathi.test'), 1,
  'someone who turned emails off gets none');

-- The real approval path: the host approves Aiko's request on mardi.
-- In the seed she is also on a trek that overlaps mardi by a day, which approval now refuses.
update memberships set status = 'left' where event_id = 'abc-share' and user_id = 'a0000000-0000-4000-8000-000000000004';
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select respond_to_request(2, true);
reset role;
select is((select count(*)::int from email_outbox where kind = 'notice' and to_email = 'aiko@sathi.test'), 1,
  'approving a request emails the joiner');

-- Staff emails -------------------------------------------------------------------
insert into reports (reporter_id, target_type, target_id, reason)
values ('a0000000-0000-4000-8000-000000000004', 'event', 'langtang', 'Looks like a scam');
select is((select count(*)::int from email_outbox where kind = 'staff' and to_email = 'team@sathi.test'), 1,
  'a new report emails Staff');
insert into reports (reporter_id, target_type, target_id, reason)
values ('a0000000-0000-4000-8000-000000000004', 'event', 'gokyo', 'Another one');
select is((select count(*)::int from email_outbox where kind = 'staff'), 1,
  'a second item within 30 minutes sends no second email');

delete from email_outbox where kind = 'staff';
insert into guides (licence_number, name, licence_status) values ('GL-99001', 'Checked Guide', 'verified');
select is((select count(*)::int from email_outbox where kind = 'staff'), 0,
  'a guide added already verified needs no check');
insert into guides (licence_number, name) values ('GL-99002', 'New Guide');
select is((select count(*)::int from email_outbox where kind = 'staff'), 1,
  'a new guide licence emails Staff');

-- Delivery through Resend ----------------------------------------------------------
update app_settings set value = 'resend' where key = 'email_provider';
delete from app_settings where key = 'email_send_url';
select deliver_email_outbox();
select is((select count(*)::int from email_outbox where sent_at is not null), 0,
  'Resend without an API key in Vault sends nothing');

select vault.create_secret('re_test_key', 'resend_api_key');
select deliver_email_outbox();
select is((select count(*)::int from email_outbox where sent_at is null), 0,
  'with the key, every queued email is handed to Resend');
select ok(exists (select 1 from net.http_request_queue
                  where url = 'https://api.resend.com/emails'
                    and headers ->> 'Authorization' = 'Bearer re_test_key'
                    and convert_from(body, 'utf8')::jsonb ->> 'from' like 'Synoh <%'),
  'the request goes to Resend with the key and a Synoh sender');

select * from finish();
rollback;
