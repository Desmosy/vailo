import * as Clipboard from 'expo-clipboard';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { QueueTitle } from '@/components/StaffQueues';
import { Badge, Button, Card, Empty, ErrorNote, Loading, T } from '@/components/ui';
import {
  claimLink,
  draftState,
  useCancelDraft,
  useDeleteDraft,
  useResendDraft,
  useStaffDrafts,
  type EventDraft,
} from '@/lib/api';
import { rangeLabel, siteUrl, timeAgo } from '@/lib/format';
import { space } from '@/theme';

const STATE_LABEL = {
  waiting: 'Waiting to be claimed',
  expired: 'Link ran out',
  claimed: 'Claimed',
  cancelled: 'Link cancelled',
} as const;

/** Treks Staff drafted for organisers, and whether each was claimed. */
export function Handover() {
  const drafts = useStaffDrafts(true);
  const rows = drafts.data ?? [];
  const claimed = rows.filter((d) => d.status === 'claimed').length;

  return (
    <View style={{ gap: space[4] }}>
      <QueueTitle
        title="Handover"
        sub="Fill in a trek for an organiser you found, then send them its claim link. They post it as its Host, and Synoh drops out. A link works once, for 14 days or until the trek starts."
      />
      <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'center', flexWrap: 'wrap' }}>
        <Button label="Draft a trek" onPress={() => router.push('/staff-draft')} />
        {rows.length ? <T tone="text2">{claimed} of {rows.length} claimed</T> : null}
      </View>
      {drafts.isLoading ? <Loading /> : null}
      <ErrorNote message={drafts.error?.message} />
      {!drafts.isLoading && !rows.length ? (
        <Empty title="No drafts yet" body="Treks you draft for organisers show here with their claim links." />
      ) : null}
      {rows.map((d) => <DraftRow key={d.id} d={d} />)}
    </View>
  );
}

function DraftRow({ d }: { d: EventDraft }) {
  const state = draftState(d);
  const resend = useResendDraft();
  const cancel = useCancelDraft();
  const remove = useDeleteDraft();
  const [copied, setCopied] = useState(false);
  const error = resend.error ?? cancel.error ?? remove.error;

  async function copy(token: string) {
    await Clipboard.setStringAsync(claimLink(token, siteUrl()));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[3], flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 200, gap: space[1] }}>
          <T v="h3">{d.fields.title}</T>
          <T tone="text2">{rangeLabel(d.fields.start_date, d.fields.end_date)}</T>
          <T tone="text2">For {d.for_whom}</T>
        </View>
        <Badge label={STATE_LABEL[state]} tone={state === 'claimed' ? 'green' : state === 'waiting' ? 'blue' : 'amber'} />
      </View>
      <T v="small" tone="text3">
        {state === 'claimed' && d.claimed_at
          ? `Claimed ${timeAgo(d.claimed_at)}`
          : state === 'waiting'
            ? `Link sent ${timeAgo(d.sent_at)}, works until ${new Date(d.expires_at).toLocaleDateString()}`
            : `Made ${timeAgo(d.created_at)}`}
      </T>
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        {state === 'claimed' && d.event_id ? (
          <Link href={`/t/${d.event_id}`} asChild>
            <Button variant="secondary" size="sm" label="Open the trek" />
          </Link>
        ) : null}
        {state === 'waiting' ? (
          <Button variant="secondary" size="sm" label={copied ? 'Link copied' : 'Copy claim link'} onPress={() => copy(d.token)} />
        ) : null}
        {state !== 'claimed' ? (
          <>
            <Button variant="secondary" size="sm" label="Change" onPress={() => router.push(`/staff-draft?id=${d.id}`)} />
            <Button
              variant="secondary"
              size="sm"
              label={state === 'waiting' ? 'New link' : 'Send a new link'}
              loading={resend.isPending}
              onPress={() => resend.mutate(d.id, { onSuccess: (token) => void copy(token) })}
            />
          </>
        ) : null}
        {state === 'waiting' ? (
          <Button variant="ghost" size="sm" label="Cancel link" loading={cancel.isPending} onPress={() => cancel.mutate(d.id)} />
        ) : null}
        {state !== 'claimed' ? (
          <Button variant="danger" size="sm" label="Delete" loading={remove.isPending} onPress={() => remove.mutate(d.id)} />
        ) : null}
      </View>
      <ErrorNote message={error?.message} />
    </Card>
  );
}
