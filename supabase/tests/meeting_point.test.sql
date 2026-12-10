-- Feature pack, slice 1: photo buckets and the Meeting point (migration 20261210000000).
-- Runs against the seed data with `supabase test db`, rolled back at the end.
-- ebc12day: host ...01, members going ...02, ...07, ...03. ...05 is not in it.

begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

select set_eq($$select id from storage.buckets where id in ('covers', 'avatars')$$, array['covers', 'avatars'],
  'the covers and avatars buckets exist without config.toml');

-- The host sets it; the group is told.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$select set_meeting_point('ebc12day', 'Kathmandu Guest House, Thamel', '6:00 on day 1')$$, 'the host sets the meeting point');
select is((select place from event_meeting_points where event_id = 'ebc12day'), 'Kathmandu Guest House, Thamel', 'the host reads it back');
reset role;
select is((select count(*)::int from notifications where event_id = 'ebc12day' and kind = 'small_change' and body like '%set the meeting point%'),
  3, 'each member going is told, not the host');

-- A member reads it; someone outside the group does not.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select time_note from event_meeting_points where event_id = 'ebc12day'), '6:00 on day 1', 'a member sees the meeting point');
select throws_ok($$select set_meeting_point('ebc12day', 'Somewhere else')$$, 'P0001', 'Only the host can do this', 'a member cannot change it');
reset role;

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from event_meeting_points where event_id = 'ebc12day'), 0, 'someone outside the group cannot see it');
reset role;

set local role anon;
select throws_ok($$select place from event_meeting_points$$, '42501', null, 'signed-out visitors cannot read meeting points');
reset role;

-- Changing it is not a Big change: nobody is asked to reconfirm.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select set_meeting_point('ebc12day', 'Tribhuvan airport, domestic terminal', '5:30');
reset role;
select is((select count(*)::int from memberships where event_id = 'ebc12day' and reconfirm = 'needed' and reconfirm_reason = 'big_change'),
  0, 'a new meeting point does not ask anyone to reconfirm');

-- An empty place clears it.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select set_meeting_point('ebc12day', '  ');
select is((select count(*)::int from event_meeting_points where event_id = 'ebc12day'), 0, 'an empty place clears it');
reset role;

select * from finish();
rollback;
