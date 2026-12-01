import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { canAskForBeds } from '@/components/Stays';
import { Button, Card, ErrorNote, Input, SectionTitle, T } from '@/components/ui';
import { tripDays } from '@/lib/format';
import { useRoutePack } from '@/lib/routePack';
import { useAskForPorters, useCancelPorters, usePorterRequests, type PorterRequest } from '@/lib/stays';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/**
 * Porters for the trek, for the group: the Host asks for a number of Porters
 * and sees a guide price; Staff find them; once confirmed, everyone going
 * sees each Porter's name and phone. The group pays them directly.
 */
export function PortersSection({ event, isHost, inGroup }: { event: Event; isHost: boolean; inGroup: boolean }) {
  const on = inGroup && !!event.route_pack;
  const list = usePorterRequests(event.id, on);
  const pack = useRoutePack(event.id, on);
  const [open, setOpen] = useState(false);
  if (!on) return null;
  const latest = list.data?.[0];
  const live = latest && (latest.status === 'asked' || latest.status === 'confirmed');
  const price = pack.data?.pack.porters;
  const days = tripDays(event.start_date, event.end_date);
  if (!isHost && !latest) return null;

  return (
    <View style={{ gap: space[3] }}>
      <SectionTitle sub="Porters carry the group's bags. They aren't in the group chat and don't take a place in the group.">Porters</SectionTitle>
      {latest ? <RequestCard event={event} r={latest} isHost={isHost} /> : null}
      {price ? (
        <T v="small" tone="text2">
          Guide price: about ${price.usd_per_day[0]} to ${price.usd_per_day[1]} a day for each porter, so ${price.usd_per_day[0] * days} to $
          {price.usd_per_day[1] * days} each for {days} days. A porter carries up to about {price.carry_kg} kg. {price.note}
        </T>
      ) : null}
      {isHost && !live ? (
        canAskForBeds(event) ? (
          open ? (
            <AskPorters event={event} onDone={() => setOpen(false)} />
          ) : (
            <Button label="Ask for porters" variant="secondary" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }} />
          )
        ) : (
          <T v="small" tone="text2">
            It is too late to ask through Vailo: the trek starts in under 5 days. Your guide or a teahouse can usually find porters.
          </T>
        )
      ) : null}
    </View>
  );
}

function RequestCard({ event, r, isHost }: { event: Event; r: PorterRequest; isHost: boolean }) {
  const t = useTheme();
  const cancel = useCancelPorters(event.id);
  const live = r.status === 'asked' || r.status === 'confirmed';
  const many = r.porters === 1 ? 'porter' : 'porters';
  return (
    <Card style={{ padding: space[4], gap: space[2], borderColor: r.status === 'confirmed' ? t.green : t.border }}>
      <T v="strong" tone={r.status === 'confirmed' ? 'green' : r.status === 'declined' ? 'red' : 'text'}>
        {r.status === 'confirmed'
          ? `${r.porters} ${many} coming`
          : r.status === 'asked'
            ? `Asked for ${r.porters} ${many}. We are finding them.`
            : r.status === 'declined'
              ? 'We could not find porters'
              : 'The porter request was cancelled'}
      </T>
      {r.reason && !live ? (
        <T v="small" tone="text2">
          {r.reason}
        </T>
      ) : null}
      {r.status === 'confirmed'
        ? r.people.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <T v="label" style={{ flex: 1 }}>
                {p.name}
              </T>
              <Pressable
                accessibilityRole="link"
                onPress={() => Linking.openURL(`tel:${p.phone.replace(/[^+\d]/g, '')}`)}
                style={{ borderWidth: 1, borderColor: t.border, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 12 }}>
                <T v="label">Call {p.phone}</T>
              </Pressable>
            </View>
          ))
        : null}
      {r.status === 'confirmed' ? (
        <T v="small" tone="text2">
          Pay each porter directly at the end of the trek. Agree the daily rate with them on the first morning.
        </T>
      ) : null}
      {isHost && live ? (
        <Pressable accessibilityRole="button" onPress={() => cancel.mutate(r.id)} style={{ alignSelf: 'flex-start' }}>
          <T v="micro" tone="text3" style={{ textDecorationLine: 'underline' }}>
            {cancel.isPending ? 'Cancelling…' : 'Cancel this request'}
          </T>
        </Pressable>
      ) : null}
      <ErrorNote message={cancel.error?.message} />
    </Card>
  );
}

function AskPorters({ event, onDone }: { event: Event; onDone: () => void }) {
  const t = useTheme();
  const ask = useAskForPorters(event.id);
  const [count, setCount] = useState('1');
  const [note, setNote] = useState('');
  const n = Number(count);
  const bad = !Number.isInteger(n) || n < 1 || n > 10;
  return (
    <View style={{ backgroundColor: t.pill, borderRadius: radius.md, padding: space[3], gap: space[2] }}>
      <T v="small" tone="text2">
        We find porters for the trek&apos;s dates and send you their names and phone numbers. The group pays them directly; nothing is paid through Vailo.
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <T v="label">Porters</T>
        <Input accessibilityLabel="Porters" value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={2} style={{ width: 72 }} />
      </View>
      <Input accessibilityLabel="Note" placeholder="Note, optional (for example: meet us in Pokhara)" value={note} onChangeText={setNote} maxLength={300} />
      <ErrorNote message={bad ? 'Ask for between 1 and 10 porters.' : ask.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Ask for porters" size="sm" disabled={bad} loading={ask.isPending} onPress={() => ask.mutate({ porters: n, note: note.trim() }, { onSuccess: onDone })} />
        <Button label="Cancel" size="sm" variant="secondary" onPress={onDone} />
      </View>
    </View>
  );
}
