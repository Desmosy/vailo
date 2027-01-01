import { useState } from 'react';
import { Linking, View } from 'react-native';

import { CompanyName } from '@/components/CompanyName';
import { CountPicker } from '@/components/CountPicker';
import { Button, Card, ErrorNote, Field, Input, SectionTitle, T } from '@/components/ui';
import { useCancelPorterRequest, useEventPorters, useRequestPorters, useRespondPorterOffer, type PorterOffer } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eventState } from '@/lib/event';
import { tripDays } from '@/lib/format';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/**
 * The Host's Porter Request. Trekking companies answer it with offers and the Host picks one.
 * If nobody answers in 48 hours, the Synoh team finds porters by phone. The group pays the porters directly.
 */
export function PorterSection({ event }: { event: Event }) {
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const live = s.isHost && !s.isCancelled && !s.hasStarted;
  const porters = useEventPorters(event.id, s.isHost);
  if (!s.isHost) return null;

  const request = porters.data?.request ?? null;
  const offers = porters.data?.offers ?? [];
  const picked = offers.find((o) => o.status === 'accepted') ?? null;
  if (!live && !request) return null;
  const days = tripDays(event.start_date, event.end_date);

  return (
    <View>
      <SectionTitle sub="Only you see this. Porters carry the group's bags; they aren't counted in the group.">Porters</SectionTitle>
      <View style={{ gap: space[4] }}>
        {!request ? (
          <AskForPorters eventId={event.id} />
        ) : request.status === 'filled' ? (
          picked ? (
            <OfferCard offer={picked} days={days} picked />
          ) : (
            <Card style={{ padding: space[5], gap: space[2] }}>
              <T v="strong">Porters arranged by the Synoh team</T>
              {request.staff_note ? <T tone="text2">{request.staff_note}</T> : null}
            </Card>
          )
        ) : (
          <OpenRequest requestId={request.id} porters={request.porters} note={request.note} offers={offers} live={live} days={days} />
        )}
      </View>
    </View>
  );
}

function AskForPorters({ eventId }: { eventId: string }) {
  const ask = useRequestPorters();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(2);
  const [note, setNote] = useState('');
  if (!open) {
    return <Button label="Ask for porters" variant="secondary" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => setOpen(true)} />;
  }
  return (
    <Card style={{ padding: space[5], gap: space[4] }}>
      <T tone="text2">Trekking companies send you offers. You pick one and pay the porters directly.</T>
      <CountPicker value={count} onChange={setCount} noun="porter" />
      <Field label="Anything they should know" hint="Optional. Bags, pick-up place, language.">
        <Input accessibilityLabel="Note for companies" value={note} onChangeText={setNote} maxLength={500} />
      </Field>
      <ErrorNote message={ask.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label={`Ask for ${count} porter${count === 1 ? '' : 's'}`}
          size="sm"
          loading={ask.isPending}
          onPress={() => ask.mutate({ eventId, porters: count, note })}
        />
        <Button label="Not now" variant="ghost" size="sm" onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}

function OpenRequest({ requestId, porters, note, offers, live, days }: {
  requestId: number;
  days: number;
  porters: number;
  note: string;
  offers: PorterOffer[];
  live: boolean;
}) {
  const cancel = useCancelPorterRequest();
  return (
    <View style={{ gap: space[3] }}>
      <T>
        You asked for {porters} porter{porters === 1 ? '' : 's'}
        {note ? `: ${note}` : '.'}
      </T>
      {!offers.length ? (
        <T tone="text2">No offers yet. If no company answers in 48 hours, the Synoh team will find porters for you.</T>
      ) : null}
      {offers.map((o) => (
        <OfferCard key={o.id} offer={o} days={days} answer={live} />
      ))}
      {live ? (
        <Button variant="ghost" size="sm" label="Cancel request" style={{ alignSelf: 'flex-start' }} loading={cancel.isPending} onPress={() => cancel.mutate(requestId)} />
      ) : null}
      <ErrorNote message={cancel.error?.message} />
    </View>
  );
}

function OfferCard({ offer, days, answer, picked }: { offer: PorterOffer; days: number; answer?: boolean; picked?: boolean }) {
  const t = useTheme();
  const respond = useRespondPorterOffer();
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space[4], gap: space[2] }}>
      {picked ? <T v="strong">You picked these porters</T> : null}
      <CompanyName company={offer.company} />
      <T>
        {offer.porters} porter{offer.porters === 1 ? '' : 's'}
        {offer.rate_usd != null ? ` · $${offer.rate_usd} each a day` : ''}
      </T>
      {offer.rate_usd != null ? (
        <T v="small" tone="text2">
          About ${offer.rate_usd * offer.porters * days} for {days} day{days === 1 ? '' : 's'}
        </T>
      ) : null}
      <T tone="text2">
        Call {offer.contact_name} on {offer.contact_phone}
      </T>
      {offer.note ? <T v="small" tone="text2">{offer.note}</T> : null}
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button variant="secondary" size="sm" label="Call" onPress={() => Linking.openURL(`tel:${offer.contact_phone.replace(/\s/g, '')}`)} />
        {answer ? (
          <>
            <Button size="sm" label="Pick this offer" loading={respond.isPending} onPress={() => respond.mutate({ id: offer.id, accept: true })} />
            <Button variant="ghost" size="sm" label="Decline" loading={respond.isPending} onPress={() => respond.mutate({ id: offer.id, accept: false })} />
          </>
        ) : null}
      </View>
      <ErrorNote message={respond.error?.message} />
    </View>
  );
}
