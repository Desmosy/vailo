-- Group chat and direct message features: replies, reactions, who has seen what,
-- unread counts, and a private live channel for "is typing" and small nudges.

-- ---------------------------------------------------------------------------
-- replies
-- ---------------------------------------------------------------------------

alter table public.messages add column reply_to bigint references public.messages(id) on delete set null;
alter table public.direct_messages add column reply_to bigint references public.direct_messages(id) on delete set null;

-- A reply has to answer a message in the same conversation.
create function public.check_reply_target() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reply_to is null then return new; end if;
  if tg_table_name = 'messages' then
    if not exists (select 1 from messages m where m.id = new.reply_to and m.event_id = new.event_id and m.channel = new.channel) then
      raise exception 'That message is not in this chat.' using errcode = '22023';
    end if;
  elsif not exists (
    select 1 from direct_messages d where d.id = new.reply_to
      and least(d.sender_id, d.recipient_id) = least(new.sender_id, new.recipient_id)
      and greatest(d.sender_id, d.recipient_id) = greatest(new.sender_id, new.recipient_id)
  ) then
    raise exception 'That message is not in this chat.' using errcode = '22023';
  end if;
  return new;
end $$;

create trigger messages_reply before insert on public.messages
  for each row execute function public.check_reply_target();
create trigger direct_messages_reply before insert on public.direct_messages
  for each row execute function public.check_reply_target();

-- ---------------------------------------------------------------------------
-- reactions: one per person per message
-- ---------------------------------------------------------------------------

-- The person is tied to auth.users, not profiles, on purpose: a link to profiles would make these
-- tables look like a second path from a message to a profile, and the API would then refuse the
-- plain "message with its sender" lookup as ambiguous.
create table public.message_reactions (
  message_id bigint not null references public.messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '😮', '😢', '👍', '🙏')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table public.dm_reactions (
  message_id bigint not null references public.direct_messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '😮', '😢', '👍', '🙏')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.message_reactions enable row level security;
alter table public.dm_reactions enable row level security;
revoke all on public.message_reactions, public.dm_reactions from anon, authenticated;
grant select, insert, update, delete on public.message_reactions, public.dm_reactions to authenticated;
-- Signed-out visitors read a trek's public questions through the same lookup, which names this
-- table. They may ask, and the policies below show them no rows.
grant select on public.message_reactions to anon;

-- The inner selects run under the reader's own access to the message tables, so a reaction is
-- visible, and can be left, only where the message itself can be read. Group chats only: a
-- trek's public questions take no reactions.
create policy "read reactions" on public.message_reactions for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_id and m.channel = 'group') and not public.blocked_with(user_id));
create policy "add reaction" on public.message_reactions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.messages m where m.id = message_id and m.channel = 'group'));
create policy "change reaction" on public.message_reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "remove reaction" on public.message_reactions for delete to authenticated
  using (user_id = auth.uid());

create policy "read reactions" on public.dm_reactions for select to authenticated
  using (exists (select 1 from public.direct_messages d where d.id = message_id));
create policy "add reaction" on public.dm_reactions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.direct_messages d where d.id = message_id));
create policy "change reaction" on public.dm_reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "remove reaction" on public.dm_reactions for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- seen: the newest message each person has read in each chat
-- ---------------------------------------------------------------------------

create table public.chat_reads (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('event', 'dm')),
  -- An event id, or for a direct chat the other person's id.
  chat_id text not null,
  last_read_id bigint not null,
  read_at timestamptz not null default now(),
  primary key (user_id, kind, chat_id)
);

alter table public.chat_reads enable row level security;
revoke all on public.chat_reads from anon, authenticated;
grant select on public.chat_reads to authenticated;

-- Your own rows, the group's rows in a chat you are in, and the other person's row in a direct chat.
create policy "read chat reads" on public.chat_reads for select to authenticated using (
  user_id = auth.uid()
  or (not public.blocked_with(user_id) and (
    (kind = 'event' and (public.is_going(chat_id) or public.is_event_guide(chat_id)))
    or (kind = 'dm' and chat_id = auth.uid()::text)
  ))
);

/** Records that the caller has read a chat up to a message. Never moves backwards. */
create function public.mark_chat_read(p_kind text, p_chat text, p_last bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  newest bigint;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_kind = 'event' then
    if not (is_going(p_chat) or is_event_guide(p_chat)) then
      raise exception 'This chat is for the group.' using errcode = '42501';
    end if;
    select max(id) into newest from messages where event_id = p_chat and channel = 'group';
  elsif p_kind = 'dm' then
    select max(id) into newest from direct_messages
    where (sender_id = auth.uid() and recipient_id::text = p_chat) or (recipient_id = auth.uid() and sender_id::text = p_chat);
  else
    raise exception 'Unknown chat.' using errcode = '22023';
  end if;
  if newest is null then return; end if;
  insert into chat_reads (user_id, kind, chat_id, last_read_id)
  values (auth.uid(), p_kind, p_chat, least(p_last, newest))
  on conflict (user_id, kind, chat_id) do update
    set last_read_id = greatest(chat_reads.last_read_id, excluded.last_read_id), read_at = now()
    where excluded.last_read_id > chat_reads.last_read_id;
end $$;

revoke execute on function public.mark_chat_read(text, text, bigint) from anon, public;
grant execute on function public.mark_chat_read(text, text, bigint) to authenticated;

/** How many messages from other people the caller has not read, per chat. Chats with none are left out. */
create function public.my_unread() returns table (kind text, id text, unread integer)
language sql stable security definer set search_path = public as $$
  select 'event', g.event_id, count(*)::integer
  from (
    select event_id from memberships where user_id = auth.uid() and status = 'going'
    union
    select a.event_id from guide_assignments a join guides gd on gd.id = a.guide_id
    where gd.profile_id = auth.uid() and gd.licence_status = 'verified' and gd.suspended_at is null
  ) g
  join messages m on m.event_id = g.event_id and m.channel = 'group'
  left join chat_reads r on r.user_id = auth.uid() and r.kind = 'event' and r.chat_id = g.event_id
  where m.user_id <> auth.uid() and m.id > coalesce(r.last_read_id, 0) and not blocked_with(m.user_id)
  group by g.event_id

  union all

  select 'dm', d.sender_id::text, count(*)::integer
  from direct_messages d
  left join chat_reads r on r.user_id = auth.uid() and r.kind = 'dm' and r.chat_id = d.sender_id::text
  where d.recipient_id = auth.uid() and d.id > coalesce(r.last_read_id, 0) and not blocked_with(d.sender_id)
  group by d.sender_id;
$$;

revoke execute on function public.my_unread() from anon, public;
grant execute on function public.my_unread() to authenticated;

-- ---------------------------------------------------------------------------
-- live channel per chat, for "is typing" and "something changed, look again"
-- ---------------------------------------------------------------------------

-- Topics are 'chat:event:<event id>' and 'chat:dm:<lower user id>:<higher user id>'.
create function public.chat_topic_allowed(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_topic like 'chat:event:%' then is_going(substr(p_topic, 12)) or is_event_guide(substr(p_topic, 12))
    when p_topic like 'chat:dm:%' then auth.uid()::text in (split_part(p_topic, ':', 3), split_part(p_topic, ':', 4))
    else false
  end;
$$;

revoke execute on function public.chat_topic_allowed(text) from anon, public;
grant execute on function public.chat_topic_allowed(text) to authenticated;

create policy "chat members listen" on realtime.messages for select to authenticated
  using (extension = 'broadcast' and public.chat_topic_allowed(realtime.topic()));
create policy "chat members signal" on realtime.messages for insert to authenticated
  with check (extension = 'broadcast' and public.chat_topic_allowed(realtime.topic()));
