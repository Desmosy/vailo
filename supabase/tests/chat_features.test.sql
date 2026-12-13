-- Chat features (migration 20261214000000): replies, reactions, seen, unread, live topics.
-- Runs against the seed data with `supabase test db`, rolled back at the end.
-- Seed: ...02, ...04, ...06 and ...08 are going on 'shivapuri'; ...03 is not.

begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- 02 writes in the group chat, 04 replies and reacts.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
insert into messages (event_id, channel, user_id, body, client_id) values ('shivapuri', 'group', 'a0000000-0000-4000-8000-000000000002', 'Chat test one', 'chat-test-1');
reset role;

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$insert into messages (event_id, channel, user_id, body, reply_to)
  select 'shivapuri', 'group', 'a0000000-0000-4000-8000-000000000004', 'Chat test reply', id from messages where client_id = 'chat-test-1'$$,
  'a member replies to a message in the same chat');
select throws_ok($$insert into messages (event_id, channel, user_id, body, reply_to)
  select 'poonhill', 'public', 'a0000000-0000-4000-8000-000000000004', 'Wrong chat', id from messages where client_id = 'chat-test-1'$$,
  '22023', null, 'a reply cannot point at a message from another chat');
select lives_ok($$insert into message_reactions (message_id, emoji) select id, '👍' from messages where client_id = 'chat-test-1'$$,
  'a member reacts');
select lives_ok($$insert into message_reactions (message_id, user_id, emoji) select id, 'a0000000-0000-4000-8000-000000000004', '❤️' from messages where client_id = 'chat-test-1'
  on conflict (message_id, user_id) do update set emoji = excluded.emoji$$, 'a member changes their reaction');
select is((select count(*)::int from message_reactions r join messages m on m.id = r.message_id where m.client_id = 'chat-test-1'), 1, 'one reaction per person');
select throws_ok($$insert into message_reactions (message_id, user_id, emoji) select id, 'a0000000-0000-4000-8000-000000000006', '👍' from messages where client_id = 'chat-test-1'$$,
  '42501', null, 'nobody reacts on someone else''s behalf');
select throws_ok($$insert into message_reactions (message_id, emoji) select id, '💩' from messages where client_id = 'chat-test-1'$$,
  '23514', null, 'only the listed reactions are accepted');

-- Unread, then read.
select is((select unread from my_unread() where kind = 'event' and id = 'shivapuri'),
  (select count(*)::int from messages where event_id = 'shivapuri' and channel = 'group' and user_id <> 'a0000000-0000-4000-8000-000000000004'),
  'messages from others count as unread');
select lives_ok($$select mark_chat_read('event', 'shivapuri', (select max(id) from messages where event_id = 'shivapuri'))$$, 'a member marks the chat read');
select is((select count(*)::int from my_unread() where kind = 'event' and id = 'shivapuri'), 0, 'nothing unread after reading');
select ok(chat_topic_allowed('chat:event:shivapuri'), 'a member may join the chat''s live topic');
reset role;

-- 02 sees that 04 has read.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from chat_reads where kind = 'event' and chat_id = 'shivapuri' and user_id = 'a0000000-0000-4000-8000-000000000004'), 1,
  'the group sees who has read');
reset role;

-- 03 is not in the group: no reactions, no reads, no marking, no live topic.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from message_reactions) + (select count(*)::int from chat_reads where chat_id = 'shivapuri'), 0,
  'an outsider sees no reactions and no reads');
select throws_ok($$select mark_chat_read('event', 'shivapuri', 1)$$, '42501', null, 'an outsider cannot mark the chat read');
select ok(not chat_topic_allowed('chat:event:shivapuri'), 'an outsider may not join the chat''s live topic');
select ok(chat_topic_allowed('chat:dm:a0000000-0000-4000-8000-000000000002:a0000000-0000-4000-8000-000000000003')
  and not chat_topic_allowed('chat:dm:a0000000-0000-4000-8000-000000000002:a0000000-0000-4000-8000-000000000004'),
  'a direct chat''s live topic is for its two people only');
reset role;

select * from finish();
rollback;
