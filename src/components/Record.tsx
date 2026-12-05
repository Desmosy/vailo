import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, Button, Card, ErrorNote, Input, SectionTitle, T } from '@/components/ui';
import { useFileAppeal, useMyStanding, useReviewsAbout, useTrekRecord } from '@/lib/api';
import { shortDate, timeAgo } from '@/lib/format';
import type { Sanction, Strike, TrekRecord } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/** Reviews only show as a share once there are enough of them to mean something. */
export const MIN_REVIEWS = 3;

/** "4 treks · 1 no-show · 80% would trek again (5 reviews)". */
export function recordLine(r: TrekRecord | undefined) {
  if (!r) return null;
  const parts = [r.treks === 1 ? '1 trek done' : `${r.treks} treks done`];
  if (r.no_shows) parts.push(r.no_shows === 1 ? '1 no-show' : `${r.no_shows} no-shows`);
  if (r.drop_outs) parts.push(r.drop_outs === 1 ? 'dropped out once' : `dropped out ${r.drop_outs} times`);
  if (r.reviews >= MIN_REVIEWS) parts.push(`${Math.round((100 * r.yes) / r.reviews)}% would trek again (${r.reviews} reviews)`);
  else if (r.reviews > 0) parts.push(r.reviews === 1 ? '1 review' : `${r.reviews} reviews`);
  return parts.join(' · ');
}

export function useRecordLine(subject: { userId?: string; guideId?: string }) {
  return recordLine(useTrekRecord(subject).data);
}

/** Reviews about a person or guide that are no longer blind, newest first. */
export function ReviewsAbout({ userId, guideId }: { userId?: string; guideId?: string }) {
  const reviews = useReviewsAbout({ userId, guideId });
  const rows = reviews.data ?? [];
  if (rows.length === 0) return null;
  return (
    <View>
      <SectionTitle sub="From people they trekked with">Reviews</SectionTitle>
      <View style={{ gap: space[4] }}>
        {rows.map((r) => (
          <View key={r.id} style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-start' }}>
            {r.reviewer ? (
              <Link href={`/u/${r.reviewer.id}`}>
                <Avatar person={r.reviewer} size={36} />
              </Link>
            ) : null}
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center', flexWrap: 'wrap' }}>
                <T v="strong">{r.reviewer?.name.split(' ')[0] ?? 'Someone'}</T>
                <Badge label={r.would_again ? 'Would trek again' : 'Would not trek again'} tone={r.would_again ? 'green' : 'neutral'} />
                <T v="micro" tone="text3">
                  {r.event ? `${r.event.title} · ` : ''}
                  {timeAgo(r.created_at)}
                </T>
              </View>
              {r.tags.length ? (
                <T v="small" tone="text2">
                  {r.tags.join(' · ')}
                </T>
              ) : null}
              {r.body ? <T>{r.body}</T> : null}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const SANCTION: Record<Sanction['kind'], string> = {
  warning: 'Warning',
  block: 'Blocked from joining and hosting',
  ban: 'Account banned',
  guide_suspended: 'Guide badge suspended',
};

const STRIKE: Record<Strike['reason'], string> = {
  no_show: 'Marked as a no-show',
  late_drop_out: 'Left after reconfirming',
  late_cancel: 'Cancelled within 7 days of the start',
};

/** The signed-in person's Strikes and the decisions they led to. Only shown when there are any. */
export function Standing({ userId }: { userId: string }) {
  const t = useTheme();
  const standing = useMyStanding(userId);
  const strikes = (standing.data?.strikes ?? []).filter((s) => !s.voided_at);
  const sanctions = (standing.data?.sanctions ?? []).filter(
    (s) => !s.lifted_at && (s.kind !== 'block' || (s.ends_at && s.ends_at > new Date().toISOString())),
  );
  if (strikes.length === 0 && sanctions.length === 0) return null;
  const serious = sanctions.some((s) => s.kind !== 'warning');

  return (
    <Card style={{ padding: space[5], gap: space[4], borderColor: serious ? t.red : t.border }}>
      <View style={{ gap: 2 }}>
        <T v="h3">Your account</T>
        <T v="small" tone="text2">
          Strikes count for a year. One is a warning, two block joining and hosting for 30 days, three are a ban.
        </T>
      </View>
      {strikes.map((s) => (
        <T key={s.id} v="small">
          {STRIKE[s.reason]}
          {s.event ? ` on ${s.event.title}` : ''}, {shortDate(s.created_at.slice(0, 10))}
        </T>
      ))}
      {sanctions.map((s) => (
        <SanctionRow key={s.id} sanction={s} userId={userId} />
      ))}
    </Card>
  );
}

function SanctionRow({ sanction: s, userId }: { sanction: Sanction; userId: string }) {
  const t = useTheme();
  const appeal = useFileAppeal(userId);
  const [writing, setWriting] = useState(false);
  const [body, setBody] = useState('');

  return (
    <View style={{ backgroundColor: s.kind === 'warning' ? t.amberBg : t.redBg, borderRadius: radius.md, padding: space[4], gap: space[2] }}>
      <T v="strong">
        {SANCTION[s.kind]}
        {s.kind === 'block' && s.ends_at ? ` until ${shortDate(s.ends_at.slice(0, 10))}` : ''}
      </T>
      {s.cause !== 'reliability' ? (
        <T v="small" tone="text2">
          Our team decided this for {s.cause === 'safety' ? 'a safety' : 'a fraud'} reason{s.note ? `: ${s.note}` : '.'}
        </T>
      ) : null}
      {s.appeal ? (
        <T v="small" tone="text2">
          {s.appeal.status === 'open'
            ? 'You appealed. Our team will look at it and let you know.'
            : s.appeal.status === 'overturned'
              ? 'Your appeal was accepted.'
              : `Your appeal was turned down${s.appeal.decision_note ? `: ${s.appeal.decision_note}` : '.'}`}
        </T>
      ) : writing ? (
        <>
          <Input
            multiline
            autoFocus
            accessibilityLabel="Why should we change this?"
            placeholder="What happened? You can appeal each decision once."
            value={body}
            onChangeText={setBody}
            maxLength={2000}
            style={{ minHeight: 90, backgroundColor: t.bg }}
          />
          <ErrorNote message={appeal.error?.message} />
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button
              label="Send appeal"
              size="sm"
              disabled={body.trim().length < 10}
              loading={appeal.isPending}
              onPress={() => appeal.mutate({ sanctionId: s.id, body: body.trim() }, { onSuccess: () => setWriting(false) })}
            />
            <Button label="Never mind" size="sm" variant="ghost" onPress={() => setWriting(false)} />
          </View>
        </>
      ) : (
        <Button label="Appeal" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => setWriting(true)} />
      )}
    </View>
  );
}
