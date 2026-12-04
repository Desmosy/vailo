import * as Linking from 'expo-linking';
import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, ErrorNote, Input, Loading, T } from '@/components/ui';
import { addDays, shortDate, weekday } from '@/lib/format';
import {
  useDecidePorters,
  useDecideStay,
  usePorterQueue,
  usePortersRung,
  useStayQueue,
  useStayRung,
  type StaffPorterRequest,
  type StaffStay,
} from '@/lib/stays';
import { space } from '@/theme';

/**
 * Staff ring Teahouses for Stay Requests and mark what they said. A stay the
 * Teahouse had confirmed and that was then cancelled needs a call too.
 */
export function StaffStays() {
  const queue = useStayQueue(true);
  const asked = (queue.data ?? []).filter((r) => r.status === 'asked');
  const toCancel = (queue.data ?? []).filter((r) => r.needs_call);
  return (
    <>
      <View style={{ gap: space[1] }}>
        <T v="h2">Beds to ring</T>
        <T v="small" tone="text2">
          Hosts ask for beds at one teahouse on one night. Ring the teahouse, then mark what it said. Each person pays the teahouse; never take money or
          promise a price.
        </T>
      </View>
      {queue.isLoading ? <Loading /> : null}
      <ErrorNote message={queue.error?.message} />
      {toCancel.length ? (
        <View style={{ gap: space[3] }}>
          <T v="eyebrow" tone="red">
            Ring to cancel ({toCancel.length})
          </T>
          {toCancel.map((r) => (
            <StayCard key={r.id} r={r} />
          ))}
        </View>
      ) : null}
      <View style={{ gap: space[3] }}>
        <T v="eyebrow" tone="text3">
          New requests ({asked.length})
        </T>
        {!queue.isLoading && asked.length === 0 ? (
          <T v="small" tone="text2">
            Nothing to ring about.
          </T>
        ) : null}
        {asked.map((r) => (
          <StayCard key={r.id} r={r} />
        ))}
      </View>
    </>
  );
}

function StayCard({ r }: { r: StaffStay }) {
  const decide = useDecideStay();
  const rung = useStayRung();
  const [reason, setReason] = useState('');
  const date = r.event ? addDays(r.event.start_date, r.night - 1) : null;
  const phones = (r.teahouse_phone ?? '').split(/[,;/]/).map((p) => p.trim()).filter(Boolean);

  return (
    <Card style={{ padding: space[4], gap: space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <T v="strong" style={{ flex: 1 }}>
          {r.teahouse_name}
        </T>
        {r.needs_call ? <Badge label={`Was confirmed · ${r.reason ?? 'cancelled'}`} tone="red" /> : null}
      </View>
      <T v="small">
        {r.beds} beds · night {r.night}
        {date ? `, ${weekday(date)} ${shortDate(date)}` : ''}
      </T>
      {r.event ? (
        <T v="small" tone="text2">
          For{' '}
          <Link href={`/t/${r.event.id}`}>
            <T v="small" tone="accent">
              {r.event.title}
            </T>
          </Link>
          {r.event.host ? `, hosted by ${r.event.host.name}` : ''}
        </T>
      ) : null}
      {r.note ? <T v="small">&ldquo;{r.note}&rdquo;</T> : null}
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        {phones.length ? (
          phones.map((p) => <Button key={p} label={`Call ${p}`} size="sm" variant="secondary" onPress={() => Linking.openURL(`tel:${p.replace(/[^+\d]/g, '')}`)} />)
        ) : (
          <T v="small" tone="text2">
            No phone number. Ask the guide or a lodge nearby.
          </T>
        )}
      </View>
      {r.needs_call ? (
        <Button label="Rang them to cancel" size="sm" loading={rung.isPending} onPress={() => rung.mutate(r.id)} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <>
          <Input accessibilityLabel="Why they said no" placeholder="If they said no: why? (shown to the host)" value={reason} onChangeText={setReason} maxLength={300} />
          <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
            <Button label="They have the beds" size="sm" loading={decide.isPending && !!decide.variables?.confirmed} onPress={() => decide.mutate({ id: r.id, confirmed: true })} />
            <Button
              label="They can't"
              size="sm"
              variant="secondary"
              loading={decide.isPending && decide.variables?.confirmed === false}
              onPress={() => decide.mutate({ id: r.id, confirmed: false, reason: reason.trim() })}
            />
          </View>
        </>
      )}
      <ErrorNote message={decide.error?.message ?? rung.error?.message} />
    </Card>
  );
}

/**
 * Staff find Porters for Porter Requests and confirm each one's name and
 * phone, or say none are free. Arranged Porters whose request was then
 * cancelled need a call too.
 */
export function StaffPorters() {
  const queue = usePorterQueue(true);
  const asked = (queue.data ?? []).filter((r) => r.status === 'asked');
  const toCancel = (queue.data ?? []).filter((r) => r.needs_call);
  return (
    <>
      <View style={{ gap: space[1] }}>
        <T v="h2">Porters to find</T>
        <T v="small" tone="text2">
          Find porters for the trek&apos;s dates and add each one&apos;s name and phone. The group pays them directly; never take money for them.
        </T>
      </View>
      {queue.isLoading ? <Loading /> : null}
      <ErrorNote message={queue.error?.message} />
      {toCancel.length ? (
        <View style={{ gap: space[3] }}>
          <T v="eyebrow" tone="red">
            Ring to cancel ({toCancel.length})
          </T>
          {toCancel.map((r) => (
            <PorterCard key={r.id} r={r} />
          ))}
        </View>
      ) : null}
      <View style={{ gap: space[3] }}>
        <T v="eyebrow" tone="text3">
          New requests ({asked.length})
        </T>
        {!queue.isLoading && asked.length === 0 ? (
          <T v="small" tone="text2">
            Nothing to arrange.
          </T>
        ) : null}
        {asked.map((r) => (
          <PorterCard key={r.id} r={r} />
        ))}
      </View>
    </>
  );
}

function PorterCard({ r }: { r: StaffPorterRequest }) {
  const decide = useDecidePorters();
  const rung = usePortersRung();
  const [people, setPeople] = useState(() => Array.from({ length: r.porters }, () => ({ name: '', phone: '' })));
  const [reason, setReason] = useState('');
  const set = (i: number, k: 'name' | 'phone', v: string) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const ready = people.every((p) => p.name.trim().length >= 2 && p.phone.replace(/[^\d]/g, '').length >= 6);

  return (
    <Card style={{ padding: space[4], gap: space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <T v="strong" style={{ flex: 1 }}>
          {r.porters} {r.porters === 1 ? 'porter' : 'porters'}
          {r.event ? `, ${shortDate(r.event.start_date)} to ${shortDate(r.event.end_date)}` : ''}
        </T>
        {r.needs_call ? <Badge label={`Was arranged · ${r.reason ?? 'cancelled'}`} tone="red" /> : null}
      </View>
      {r.event ? (
        <T v="small" tone="text2">
          For{' '}
          <Link href={`/t/${r.event.id}`}>
            <T v="small" tone="accent">
              {r.event.title}
            </T>
          </Link>
          {r.event.host ? `, hosted by ${r.event.host.name}` : ''}. Starts at {r.event.start_point}.
        </T>
      ) : null}
      {r.note ? <T v="small">&ldquo;{r.note}&rdquo;</T> : null}
      {r.needs_call ? (
        <>
          {r.people.map((p) => (
            <Button key={p.id} label={`Call ${p.name}, ${p.phone}`} size="sm" variant="secondary" onPress={() => Linking.openURL(`tel:${p.phone.replace(/[^+\d]/g, '')}`)} style={{ alignSelf: 'flex-start' }} />
          ))}
          <Button label="Rang them to cancel" size="sm" loading={rung.isPending} onPress={() => rung.mutate(r.id)} style={{ alignSelf: 'flex-start' }} />
        </>
      ) : (
        <>
          {people.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space[2] }}>
              <Input accessibilityLabel={`Porter ${i + 1} name`} placeholder={`Porter ${i + 1} name`} value={p.name} onChangeText={(v) => set(i, 'name', v)} maxLength={80} style={{ flex: 1 }} />
              <Input accessibilityLabel={`Porter ${i + 1} phone`} placeholder="Phone" value={p.phone} onChangeText={(v) => set(i, 'phone', v)} keyboardType="phone-pad" maxLength={30} style={{ flex: 1 }} />
            </View>
          ))}
          <Input accessibilityLabel="Why no porters" placeholder="If you can't find any: why? (shown to the host)" value={reason} onChangeText={setReason} maxLength={300} />
          <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
            <Button
              label="Confirm these porters"
              size="sm"
              disabled={!ready}
              loading={decide.isPending && !!decide.variables?.porters}
              onPress={() => decide.mutate({ id: r.id, porters: people.map((p) => ({ name: p.name.trim(), phone: p.phone.trim() })) })}
            />
            <Button
              label="Can't find any"
              size="sm"
              variant="secondary"
              loading={decide.isPending && !decide.variables?.porters}
              onPress={() => decide.mutate({ id: r.id, porters: null, reason: reason.trim() })}
            />
          </View>
        </>
      )}
      <ErrorNote message={decide.error?.message ?? rung.error?.message} />
    </Card>
  );
}
