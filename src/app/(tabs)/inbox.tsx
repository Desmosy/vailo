import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Cover } from '@/components/Cover';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Avatar, Button, Empty, Loading, T } from '@/components/ui';
import { useInbox, useMarkNotificationsRead, useNotifications } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import type { InboxRow, Notification } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

function Row({ row }: { row: InboxRow }) {
  const t = useTheme();
  const [hovered, setHovered] = useState(false);
  const preview = row.last_body
    ? `${row.last_sender && (row.kind === 'event' || row.last_sender === 'You') ? `${row.last_sender.split(' ')[0]}: ` : ''}${row.last_body}`
    : 'No messages yet. Say hi.';

  // Group chat URLs keep saying "trek" because people see them.
  const href = `/chat/${row.kind === 'event' ? 'trek' : 'dm'}/${row.id}` as const;

  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link"
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.row, { backgroundColor: hovered ? t.pill : 'transparent' }])}>
        {row.kind === 'event' ? (
          <Cover region={row.region ?? 'other'} seed={row.cover_seed ?? 0} url={row.cover_url} radius={12} aspect={1} style={{ width: 52 }} />
        ) : (
          <Avatar person={{ id: row.id, name: row.title, avatar_url: row.avatar_url }} size={52} />
        )}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[2] }}>
            <T v="strong" style={{ flexShrink: 1 }} numberOfLines={1}>
              {row.title}
            </T>
            <T v="micro" tone="text3">
              {row.last_body ? timeAgo(row.last_at) : ''}
            </T>
          </View>
          <T v="small" tone="text2" numberOfLines={1}>
            {preview}
          </T>
        </View>
      </Pressable>
    </Link>
  );
}

function Update({ note }: { note: Notification }) {
  const t = useTheme();
  const unread = !note.read_at;
  return (
    <Pressable
      accessibilityRole="link"
      disabled={!note.event_id}
      onPress={() => note.event_id && router.push(`/t/${note.event_id}`)}
      style={StyleSheet.flatten([styles.row, { alignItems: 'flex-start' }])}>
      <View style={{ width: 10, paddingTop: 7 }}>
        {unread ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[2] }}>
          <T v="strong" style={{ flexShrink: 1 }}>
            {note.title}
          </T>
          <T v="micro" tone="text3">
            {timeAgo(note.created_at)}
          </T>
        </View>
        {note.body ? (
          <T v="small" tone="text2">
            {note.body}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Changes to treks you are in, answers to your requests and so on. Read when you open this screen. */
function Updates({ userId }: { userId: string }) {
  const notes = useNotifications(userId);
  const markRead = useMarkNotificationsRead(userId);
  const [all, setAll] = useState(false);
  const rows = notes.data ?? [];
  const unread = rows.some((n) => !n.read_at);

  useEffect(() => {
    // Leave the dots showing for this visit, but clear the badge.
    if (unread && !markRead.isPending) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, 4);
  return (
    <View style={{ marginBottom: space[8] }}>
      <T v="h2" style={{ marginBottom: space[2] }}>
        Updates
      </T>
      <View style={{ marginHorizontal: -space[3] }}>
        {shown.map((n) => (
          <Update key={n.id} note={n} />
        ))}
      </View>
      {rows.length > 4 ? (
        <Button label={all ? 'Show fewer' : `Show all ${rows.length}`} size="sm" variant="ghost" onPress={() => setAll((v) => !v)} />
      ) : null}
    </View>
  );
}

export default function Inbox() {
  const { userId, ready } = useAuth();
  const inbox = useInbox(userId);

  return (
    <View style={{ flex: 1 }}>
      <TopBar tabTitle="Messages" />
      <Page maxWidth={720}>
        <T v="h1" accessibilityRole="header" style={{ marginBottom: space[5] }}>
          Messages
        </T>
        {!ready || inbox.isLoading ? (
          <Loading />
        ) : !userId ? (
          <SignedOut title="Chat with your group" body="Sign in to message hosts and the people you are trekking with." />
        ) : (
          <>
            <Updates userId={userId} />
            {(inbox.data ?? []).length === 0 ? (
              <Empty
                title="No conversations yet"
                body="When you join a trek you get its group chat. You can also message any host from their trek page."
              />
            ) : (
              <View style={{ marginHorizontal: -space[3] }}>
                {inbox.data!.map((row) => (
                  <Row key={`${row.kind}:${row.id}`} row={row} />
                ))}
              </View>
            )}
          </>
        )}
      </Page>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderRadius: radius.lg },
});
