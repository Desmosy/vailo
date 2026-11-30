import { Link, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';

import { Chat } from '@/components/Chat';
import { Cover } from '@/components/Cover';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Avatar, Button, Empty, Loading, T } from '@/components/ui';
import {
  useDirectMessages,
  useProfile,
  useSendDirectMessage,
  useSendTrekMessage,
  useTrek,
  useTrekMessages,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { compactRange } from '@/lib/format';
import { trekState } from '@/lib/trek';
import { HEADER, space, useTheme, useWide } from '@/theme';

export default function ChatScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const { userId, ready } = useAuth();

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in');
  }, [ready, userId]);

  if (!userId) return <Loading />;
  return kind === 'dm' ? <DirectChat me={userId} other={id} /> : <GroupChat me={userId} trekId={id} />;
}

function GroupChat({ me, trekId }: { me: string; trekId: string }) {
  const t = useTheme();
  const wide = useWide();
  const trek = useTrek(trekId);
  const member = trek.data ? trekState(trek.data, me).isGoing : false;
  const messages = useTrekMessages(trekId, 'group', member);
  const send = useSendTrekMessage(trekId, 'group', me);

  if (trek.isLoading) return <Loading />;

  if (!trek.data || !member) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Group chat" />
        <Page>
          <Empty
            title="This chat is for the group"
            body="Join the trek first. Once you are in, the chat opens up."
            action={<Button label="View the trek" onPress={() => router.replace(`/t/${trekId}`)} />}
          />
        </Page>
      </View>
    );
  }

  const going = trekState(trek.data, me).going;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: wide ? HEADER : 0 }}>
      <TopBar back title="Group chat" />
      <Link href={`/t/${trekId}`} asChild>
        <Pressable
          accessibilityRole="link"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            paddingHorizontal: space[4],
            paddingVertical: space[2],
            borderBottomWidth: 1,
            borderBottomColor: t.border,
          }}>
          <Cover region={trek.data.region} seed={trek.data.cover_seed} url={trek.data.cover_url} radius={10} aspect={1} style={{ width: 44 }} />
          <View style={{ flex: 1 }}>
            <T v="label" numberOfLines={1}>
              {trek.data.title}
            </T>
            <T v="small" tone="text2">
              {compactRange(trek.data.start_date, trek.data.end_date)} · {going.length} in the group
            </T>
          </View>
        </Pressable>
      </Link>
      <Chat
        me={me}
        showNames
        messages={messages.data}
        loading={messages.isLoading}
        onSend={(body) => send.mutate(body)}
        sending={send.isPending}
        error={send.error?.message}
        emptyText="This is the start of the group chat. Say hi and sort out where to meet."
      />
    </View>
  );
}

function DirectChat({ me, other }: { me: string; other: string }) {
  const t = useTheme();
  const wide = useWide();
  const person = useProfile(other);
  const messages = useDirectMessages(me, other);
  const send = useSendDirectMessage(me, other);

  if (person.isLoading) return <Loading />;

  if (!person.data || other === me) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Message" />
        <Page>
          <Empty title="Person not found" body="This profile does not exist any more." />
        </Page>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: wide ? HEADER : 0 }}>
      <TopBar back title="Message" />
      <Link href={`/u/${other}`} asChild>
        <Pressable
          accessibilityRole="link"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            paddingHorizontal: space[4],
            paddingVertical: space[2],
            borderBottomWidth: 1,
            borderBottomColor: t.border,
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
      <Chat
        me={me}
        showNames={false}
        messages={messages.data}
        loading={messages.isLoading}
        onSend={(body) => send.mutate(body)}
        sending={send.isPending}
        error={send.error?.message}
        emptyText={`Start the conversation with ${person.data.name.split(' ')[0]}.`}
      />
    </View>
  );
}
