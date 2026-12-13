import { Link } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Cover } from '@/components/Cover';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Avatar, Badge, Empty, Loading, T } from '@/components/ui';
import { useInbox, useUnread, useWaitingRequests } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import type { InboxRow, InviteWithEvent, RequestWithEvent } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

function Row({ row, unread = 0 }: { row: InboxRow; unread?: number }) {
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <T v={unread ? 'label' : 'small'} tone={unread ? 'text' : 'text2'} numberOfLines={1} style={{ flex: 1 }}>
              {preview}
            </T>
            {unread ? (
              <View accessibilityLabel={`${unread} unread`} style={[styles.unread, { backgroundColor: t.accent }]}>
                <T v="micro" tone="onPrimary">
                  {unread > 9 ? '9+' : unread}
                </T>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

/** A Join Request waiting on the Host: opens a chat with the person who asked. */
function RequestRow({ request }: { request: RequestWithEvent }) {
  const t = useTheme();
  const [hovered, setHovered] = useState(false);
  return (
    <Link href={`/chat/dm/${request.user_id}`} asChild>
      <Pressable
        accessibilityRole="link"
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.row, { backgroundColor: hovered ? t.pill : 'transparent' }])}>
        <Avatar person={request.profile} size={52} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[2] }}>
            <T v="strong" style={{ flexShrink: 1 }} numberOfLines={1}>
              {request.profile.name.split(' ')[0]} asked to join {request.event.title}
            </T>
            <T v="micro" tone="text3">
              {timeAgo(request.created_at)}
            </T>
          </View>
          <T v="small" tone="text2" numberOfLines={1}>
            {request.status === 'waitlisted' ? 'Waitlist. ' : ''}
            {request.note || 'No note.'}
          </T>
        </View>
      </Pressable>
    </Link>
  );
}

/** A Member Invite waiting on the signed-in person: opens the trek, where they join with one tap. */
function InviteRow({ invite }: { invite: InviteWithEvent }) {
  const t = useTheme();
  const [hovered, setHovered] = useState(false);
  return (
    <Link href={`/t/${invite.event_id}`} asChild>
      <Pressable
        accessibilityRole="link"
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.row, { backgroundColor: hovered ? t.pill : 'transparent' }])}>
        <Cover region={invite.event.region} seed={invite.event.cover_seed} url={invite.event.cover_url} radius={12} aspect={1} style={{ width: 52 }} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] }}>
            <T v="strong" style={{ flexShrink: 1 }} numberOfLines={1}>
              {invite.event.host.name.split(' ')[0]} invited you to {invite.event.title}
            </T>
            <Badge label="Invite" tone="blue" />
          </View>
          <T v="small" tone="text2" numberOfLines={1}>
            Open the trek to join with one tap.
          </T>
        </View>
      </Pressable>
    </Link>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[1] }}>
      <T v="eyebrow" tone="text3">
        {title}
      </T>
      <View style={{ marginHorizontal: -space[3] }}>{children}</View>
    </View>
  );
}

export default function Inbox() {
  const { userId, ready } = useAuth();
  const inbox = useInbox(userId);
  const unread = useUnread(userId);
  const waiting = useWaitingRequests(userId);
  const requests = waiting.data?.requests ?? [];
  const invites = waiting.data?.invites ?? [];
  const rows = inbox.data ?? [];
  const treks = rows.filter((r) => r.kind === 'event');
  const direct = rows.filter((r) => r.kind !== 'event');

  return (
    <View style={{ flex: 1 }}>
      <TopBar tabTitle="Messages" />
      <Page
        footer={false}
        maxWidth={720}
        section="inbox"
        onRefresh={userId ? () => Promise.all([inbox.refetch(), waiting.refetch()]) : undefined}>
        <T v="h1" accessibilityRole="header" style={{ marginBottom: space[5] }}>
          Messages
        </T>
        {!ready || inbox.isLoading ? (
          <Loading />
        ) : !userId ? (
          <SignedOut title="Chat with your group" body="Sign in to message hosts and the people you are trekking with." />
        ) : (
          <View style={{ gap: space[6] }}>
            {/* Requests only shows when something waits on you. */}
            {requests.length || invites.length ? (
              <Section title="Requests">
                {invites.map((i) => (
                  <InviteRow key={`invite:${i.event_id}`} invite={i} />
                ))}
                {requests.map((r) => (
                  <RequestRow key={`request:${r.id}`} request={r} />
                ))}
              </Section>
            ) : null}
            {rows.length === 0 ? (
              requests.length || invites.length ? null : (
                <Empty
                  title="No conversations yet"
                  body="When you join a trek you get its group chat. You can also message any host from their trek page."
                />
              )
            ) : (
              <>
                {treks.length ? (
                  <Section title="Treks">
                    {treks.map((row) => (
                      <Row key={`${row.kind}:${row.id}`} row={row} unread={unread.data?.[`${row.kind}:${row.id}`]} />
                    ))}
                  </Section>
                ) : null}
                {direct.length ? (
                  <Section title="Direct">
                    {direct.map((row) => (
                      <Row key={`${row.kind}:${row.id}`} row={row} unread={unread.data?.[`${row.kind}:${row.id}`]} />
                    ))}
                  </Section>
                ) : null}
              </>
            )}
          </View>
        )}
      </Page>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderRadius: radius.lg },
  unread: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
