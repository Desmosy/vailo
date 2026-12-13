import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Avatar, Button, ErrorNote, Input, T } from '@/components/ui';
import { useCancelMemberInvite, useInviteMember, usePeopleSearch } from '@/lib/api';
import { flag } from '@/lib/countries';
import { eventState } from '@/lib/event';
import { compactRange, siteUrl } from '@/lib/format';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/**
 * The host adds people they know. Each one is told and joins with one tap, with no wait
 * for approval. Only people who already have a Synoh profile can be found; anyone else can be
 * sent the trek link by email, written in the host's own mail app.
 */
export function InvitePeople({ event }: { event: Event }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const search = usePeopleSearch(q, open);
  const invite = useInviteMember(event.id);
  const cancel = useCancelMemberInvite(event.id);
  const [email, setEmail] = useState('');
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  // Opens the host's mail app with the invite written out. Nothing is sent from Synoh itself.
  function emailInvite() {
    const link = `${siteUrl()}/t/${event.id}`;
    const subject = `Join my trek on Synoh: ${event.title}`;
    const body = `Hi,\n\nI am going on "${event.title}" (${compactRange(event.start_date, event.end_date)}) and would like you to come.\n\nSee the plan and ask to join here:\n${link}\n`;
    void Linking.openURL(`mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
    setEmail('');
  }

  const invited = event.member_invites ?? [];
  const going = new Set(eventState(event, null).going.map((m) => m.user_id));
  const waiting = new Set(invited.map((i) => i.user_id));
  const found = (search.data ?? []).filter((p) => p.name && !going.has(p.id) && !waiting.has(p.id));

  return (
    <View style={{ gap: space[3] }}>
      {invited.length > 0 ? (
        <View style={{ gap: space[2] }}>
          <T v="label">{invited.length === 1 ? '1 invite waiting' : `${invited.length} invites waiting`}</T>
          {invited.map((i) => (
            <View key={i.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
              <Avatar person={i.profile} size={32} />
              <T v="label" numberOfLines={1} style={{ flex: 1 }}>
                {i.profile.name}
              </T>
              <Button label="Cancel" size="sm" variant="ghost" onPress={() => cancel.mutate(i.user_id)} />
            </View>
          ))}
        </View>
      ) : null}

      {open ? (
        <View style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space[4], gap: space[3] }}>
          <T v="small" tone="text2">
            Search by name. They join with one tap.
          </T>
          <Input autoFocus accessibilityLabel="Name" placeholder="Name" value={q} onChangeText={setQ} autoCorrect={false} />
          {found.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
              <Avatar person={p} size={32} />
              <T v="label" numberOfLines={1} style={{ flex: 1 }}>
                {p.name} {flag(p.country)}
              </T>
              <Button label="Invite" size="sm" onPress={() => invite.mutate(p.id, { onSuccess: () => setQ('') })} loading={invite.isPending && invite.variables === p.id} />
            </View>
          ))}
          {q.trim().length >= 2 && !search.isLoading && found.length === 0 ? (
            <T v="small" tone="text3">
              Nobody by that name. Email them the link below.
            </T>
          ) : null}
          <View style={{ gap: space[2], borderTopWidth: 1, borderTopColor: t.border, paddingTop: space[3] }}>
            <T v="small" tone="text2">
              Not on Synoh yet? Email them the trek link.
            </T>
            <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
              <Input
                accessibilityLabel="Their email"
                placeholder="friend@gmail.com"
                value={email}
                onChangeText={setEmail}
                onSubmitEditing={() => emailOk && emailInvite()}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                style={{ flex: 1 }}
              />
              <Button label="Email" size="sm" variant="secondary" disabled={!emailOk} onPress={emailInvite} />
            </View>
          </View>
          <ErrorNote message={invite.error?.message ?? cancel.error?.message} />
          <Button
            label="Done"
            size="sm"
            variant="ghost"
            style={{ alignSelf: 'flex-start' }}
            onPress={() => {
              setOpen(false);
              setQ('');
              setEmail('');
            }}
          />
        </View>
      ) : (
        <Button label="Invite members" variant="secondary" onPress={() => setOpen(true)} full />
      )}
    </View>
  );
}
