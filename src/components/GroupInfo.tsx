import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { MapPin, MessageCircle } from '@/components/Icon';
import { InvitePeople } from '@/components/InvitePeople';
import { Sheet } from '@/components/Sheet';
import { Avatar, Badge, Button, ErrorNote, Input, T, VerifiedTick } from '@/components/ui';
import { useMeetingPoint, useRemoveMember } from '@/lib/api';
import { eventState } from '@/lib/event';
import { compactRange } from '@/lib/format';
import type { Event, Membership, Profile } from '@/lib/types';
import { pstyle, radius, space, useTheme } from '@/theme';

/**
 * Who is in a trek's group chat, where the group meets, and the way to each person.
 * Before the start, the host can also take someone out of the group from here.
 */
export function GroupInfo({ event, me, visible, onClose }: { event: Event; me: string; visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const state = eventState(event, me);
  const meeting = useMeetingPoint(event.id, visible);
  const remove = useRemoveMember(event.id);
  const [removing, setRemoving] = useState<Membership | null>(null);
  const [reason, setReason] = useState('');
  const canRemove = state.isHost && !state.hasStarted && event.status === 'open';
  const close = () => {
    setRemoving(null);
    setReason('');
    remove.reset();
    onClose();
  };
  // A verified guide with their own account is in the chat too, unless they are already listed as going.
  const guide = state.guideVerified && state.guide?.profile_id ? state.guide : null;
  const guideListed = !!guide && state.going.some((m) => m.user_id === guide.profile_id);

  const go = (href: `/u/${string}` | `/chat/dm/${string}` | `/t/${string}`) => {
    close();
    router.push(href);
  };

  const row = (person: Pick<Profile, 'id' | 'name' | 'avatar_url'>, tags: string[], verified: boolean, member?: Membership) => (
    <View key={person.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${person.name}, view profile`}
        onPress={() => go(`/u/${person.id}`)}
        style={pstyle(({ hovered }) => [
          { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], padding: 6, borderRadius: radius.md },
          hovered && { backgroundColor: t.pill },
        ])}>
        <Avatar person={person} size={40} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <T v="label" numberOfLines={1} style={{ flexShrink: 1 }}>
              {person.id === me ? `${person.name} (you)` : person.name}
            </T>
            {verified ? <VerifiedTick size={15} /> : null}
          </View>
          {tags.length ? (
            <View style={{ flexDirection: 'row', gap: 4, marginTop: 2 }}>
              {tags.map((tag) => (
                <Badge key={tag} label={tag} tone="neutral" />
              ))}
            </View>
          ) : null}
        </View>
      </Pressable>
      {person.id !== me ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Message ${person.name}`}
          onPress={() => go(`/chat/dm/${person.id}`)}
          style={pstyle(({ hovered }) => [{ padding: 8, borderRadius: radius.pill }, hovered && { backgroundColor: t.pill }])}>
          <MessageCircle size={20} color={t.text} />
        </Pressable>
      ) : null}
      {canRemove && member && person.id !== me ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${person.name} from the group`}
          onPress={() => setRemoving(member)}
          style={pstyle(({ hovered }) => [{ paddingHorizontal: 10, height: 36, justifyContent: 'center', borderRadius: radius.pill }, hovered && { backgroundColor: t.pill }])}>
          <T v="small" tone="text2">
            Remove
          </T>
        </Pressable>
      ) : null}
    </View>
  );

  const first = removing?.profile.name.split(' ')[0] ?? '';
  const count = state.going.length + (guide && !guideListed ? 1 : 0);

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={removing ? `Remove ${first} from the group?` : event.title}
      body={removing ? undefined : compactRange(event.start_date, event.end_date)}
      maxWidth={440}>
      {removing ? (
        <View style={{ gap: space[3] }}>
          <T v="small" tone="text2">
            {first} is told they were removed, but not why. Your reason is only for our team. It is not a strike for {first}, and they can report you
            if they think it was unfair.
          </T>
          <Input
            multiline
            autoFocus
            accessibilityLabel="Reason for removing"
            placeholder="Why? Only our team sees this."
            value={reason}
            onChangeText={setReason}
            maxLength={500}
            style={{ minHeight: 72 }}
          />
          <ErrorNote message={remove.error?.message} />
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button
              label={`Remove ${first}`}
              size="sm"
              variant="danger"
              disabled={reason.trim().length < 3}
              loading={remove.isPending}
              onPress={() =>
                remove.mutate(
                  { userId: removing.user_id, reason: reason.trim() },
                  {
                    onSuccess: () => {
                      setRemoving(null);
                      setReason('');
                    },
                  },
                )
              }
            />
            <Button
              label="Never mind"
              size="sm"
              variant="ghost"
              onPress={() => {
                setRemoving(null);
                setReason('');
                remove.reset();
              }}
            />
          </View>
        </View>
      ) : (
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space[4] }}>
        {meeting.data ? (
          <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'flex-start' }}>
            <MapPin size={18} color={t.text} />
            <View style={{ flex: 1 }}>
              <T v="label">Meeting point</T>
              <T v="small" tone="text2">
                {meeting.data.place}
                {meeting.data.time_note ? ` · ${meeting.data.time_note}` : ''}
              </T>
            </View>
          </View>
        ) : null}
        <View style={{ gap: 2 }}>
          <T v="micro" tone="text3" style={{ marginBottom: 4 }}>
            {count} in the group
          </T>
          {state.going.map((m) =>
            row(
              m.profile,
              [m.user_id === event.host_id ? 'Host' : null, guide && m.user_id === guide.profile_id ? 'Guide' : null].filter((x): x is string => !!x),
              !!m.profile.id_verified_at,
              m,
            ),
          )}
          {guide && !guideListed ? row({ id: guide.profile_id!, name: guide.name, avatar_url: null }, ['Guide'], false) : null}
        </View>
        {canRemove ? <InvitePeople event={event} flat /> : null}
        {state.isHost && state.hasStarted && event.status === 'open' ? (
          <T v="small" tone="text2">
            The trek has started, so you can't remove people here. If someone is a problem, report one of their messages and our team will step in.
          </T>
        ) : null}
        <Button label="View the trek" variant="ghost" onPress={() => go(`/t/${event.id}`)} />
      </ScrollView>
      )}
    </Sheet>
  );
}
