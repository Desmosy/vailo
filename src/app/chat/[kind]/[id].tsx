import { Link, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Chat } from '@/components/Chat';
import { Cover } from '@/components/Cover';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Avatar, AvatarStack, Button, Empty, Loading, T } from '@/components/ui';
import {
  useDirectMessages,
  useProfile,
  useSendDirectMessage,
  useSendEventMessage,
  useEvent,
  useEventMessages,
  useOlderDirectMessages,
  useOlderEventMessages,
  useBlocked,
  useRequestsBetween,
  useChatReads,
  useChatSignals,
  useMarkChatRead,
  useReact,
  useUnsend,
  type ChatRef,
} from '@/lib/api';
import { GroupInfo } from '@/components/GroupInfo';
import { ReportBox } from '@/components/ReportBox';
import { Sheet } from '@/components/Sheet';
import type { Message } from '@/lib/types';
import { RequestCard } from '@/components/RequestCard';
import { useAuth } from '@/lib/auth';
import { compactRange } from '@/lib/format';
import { eventState } from '@/lib/event';
import { ChevronLeft } from '@/components/Icon';
import { HEADER, pstyle, radius, space, useTheme, useWide } from '@/theme';

export default function ChatScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const { userId, ready } = useAuth();

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in');
  }, [ready, userId]);

  if (!userId) return <Loading />;
  return kind === 'dm' ? <DirectChat key={userId + id} me={userId} other={id} /> : <GroupChat key={userId + id} me={userId} eventId={id} />;
}

/** Back to the list of chats. Wide screens only: phones have the arrow in the top bar. */
function BackToMessages() {
  const t = useTheme();
  const wide = useWide();
  if (!wide) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back to messages"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/inbox'))}
      style={pstyle(({ hovered }) => [{ padding: 8, marginLeft: space[2], borderRadius: radius.pill }, hovered && { backgroundColor: t.pill }])}>
      <ChevronLeft size={22} color={t.text} />
    </Pressable>
  );
}

/** Reactions, seen and typing for one open chat, ready to hand to <Chat>. */
function useChatExtras(chat: ChatRef, me: string, enabled: boolean) {
  const myProfile = useProfile(me);
  const signals = useChatSignals(chat, me, myProfile.data?.name ?? 'Someone');
  const reads = useChatReads(chat, me);
  const markRead = useMarkChatRead(chat);
  const react = useReact(chat, me);
  return {
    reads: reads.data,
    typing: signals.typing,
    onTyping: signals.sendTyping,
    onReact: (messageId: number, emoji: string | null) =>
      react.mutate({ messageId, emoji }, { onSuccess: () => signals.notify('reactions') }),
    onRead: (lastId: number) => {
      if (enabled) void markRead(lastId).then((moved) => moved && signals.notify('reads'));
    },
  };
}

function GroupChat({ me, eventId }: { me: string; eventId: string }) {
  const t = useTheme();
  const wide = useWide();
  const event = useEvent(eventId);
  const state = event.data ? eventState(event.data, me) : null;
  // People going, and a verified guide assigned to the trek.
  const member = !!state && (state.isGoing || state.guideInChat);
  const messages = useEventMessages(eventId, 'group', member);
  const older = useOlderEventMessages(eventId, 'group');
  const send = useSendEventMessage(eventId, 'group', me);
  const extras = useChatExtras({ kind: 'event', id: eventId }, me, member);
  const unsend = useUnsend(eventId, me);
  const [info, setInfo] = useState(false);
  const [reporting, setReporting] = useState<Message | null>(null);

  if (event.isLoading) return <Loading />;

  if (!event.data || !member) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Group chat" />
        <Page footer={false}>
          <Empty
            title="This chat is for the group"
            body="Join the trek first. Once you are in, the chat opens up."
            action={<Button label="View the trek" onPress={() => router.replace(`/t/${eventId}`)} />}
          />
        </Page>
      </View>
    );
  }

  const going = eventState(event.data, me).going;
  const people = Object.fromEntries(going.map((m) => [m.user_id, { name: m.profile.name }]));
  const names = going.map((m) => (m.user_id === me ? 'You' : m.profile.name.split(' ')[0]));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: wide ? HEADER : 0 }}>
      <TopBar back title="Group chat" />
      <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: t.border }}>
      <BackToMessages />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${event.data.title}, group details`}
        onPress={() => setInfo(true)}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[3],
          paddingHorizontal: wide ? space[2] : space[4],
          paddingVertical: space[2],
        }}>
        <Cover region={event.data.region} seed={event.data.cover_seed} url={event.data.cover_url} radius={10} aspect={1} style={{ width: 44 }} />
        <View style={{ flex: 1 }}>
          <T v="label" numberOfLines={1}>
            {event.data.title}
          </T>
          <T v="small" tone="text2" numberOfLines={1}>
            {event.data.status === 'cancelled' ? 'Cancelled · Chat remains open' : `${compactRange(event.data.start_date, event.data.end_date)} · ${names.join(', ')}`}
          </T>
        </View>
        <AvatarStack people={going.map((m) => m.profile)} size={28} max={4} ring={t.bg} />
        <T v="small" tone="text2">
          {going.length > 4 ? `+${going.length - 4} · ` : ''}Details
        </T>
      </Pressable>
      </View>
      <Chat
        me={me}
        showNames
        messages={messages.data}
        loading={messages.isLoading}
        older={older}
        onSend={(body) => send.mutateAsync(body)}
        error={send.error?.message}
        emptyText="This is the start of the group chat. Say hi and sort out where to meet."
        people={people}
        others={going.filter((m) => m.user_id !== me).length}
        onUnsend={(messageId) => unsend.mutateAsync(messageId)}
        onReport={setReporting}
        {...extras}
      />
      <GroupInfo event={event.data} me={me} visible={info} onClose={() => setInfo(false)} />
      <Sheet
        visible={!!reporting}
        onClose={() => setReporting(null)}
        title="Report this message"
        body={reporting ? `${reporting.profile?.name ?? 'Someone'}: ${reporting.body.slice(0, 140)}` : undefined}>
        {reporting ? (
          <ReportBox type="message" targetId={String(reporting.id)} question="What is wrong with this message?" onClose={() => setReporting(null)} />
        ) : null}
      </Sheet>
    </View>
  );
}

function DirectChat({ me, other }: { me: string; other: string }) {
  const t = useTheme();
  const wide = useWide();
  const person = useProfile(other);
  const messages = useDirectMessages(me, other);
  const older = useOlderDirectMessages(me, other);
  const send = useSendDirectMessage(me, other);
  const blocks = useBlocked(me);
  const iBlocked = !!blocks.data?.has(other);
  const requests = useRequestsBetween(me, other);
  const extras = useChatExtras({ kind: 'dm', id: other }, me, true);

  if (person.isLoading) return <Loading />;

  if (!person.data || other === me) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Message" />
        <Page footer={false}>
          <Empty title="Person not found" body="This profile does not exist any more." />
        </Page>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: wide ? HEADER : 0 }}>
      <TopBar back title="Message" />
      <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: t.border }}>
      <BackToMessages />
      <Link href={`/u/${other}`} asChild>
        <Pressable
          accessibilityRole="link"
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            paddingHorizontal: wide ? space[2] : space[4],
            paddingVertical: space[2],
          }}>
          <Avatar person={person.data} size={36} />
          <View style={{ flex: 1 }}>
            <T v="label">{person.data.name}</T>
            <T v="small" tone="text2">
              View profile
            </T>
          </View>
        </Pressable>
      </Link>
      </View>
      {requests.data?.length ? (
        // Join Requests between the two, with the note, before the messages.
        <View style={{ paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: 1, borderBottomColor: t.border, alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 560, gap: space[2] }}>
            {requests.data.slice(0, 2).map((r) => (
              <RequestCard key={r.id} request={r} me={me} />
            ))}
          </View>
        </View>
      ) : null}
      <Chat
        me={me}
        showNames={false}
        messages={messages.data}
        loading={messages.isLoading}
        older={older}
        onSend={(body) => send.mutateAsync(body)}
        error={send.error?.message}
        emptyText={`Start the conversation with ${person.data.name.split(' ')[0]}.`}
        people={{ [other]: { name: person.data.name } }}
        others={1}
        {...extras}
        blocked={
          iBlocked ? (
            <T tone="text2">You blocked {person.data.name.split(' ')[0]}. Unblock them from their profile to send a message.</T>
          ) : undefined
        }
      />
    </View>
  );
}
