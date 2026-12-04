import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Badge, Button, Card, SectionTitle, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { eventState } from '@/lib/event';
import { checkState, hasPack, useRoutePackPreview, type Warning } from '@/lib/routePack';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/**
 * The Route Pack on a trek page, when Staff have switched it on. People going
 * get a way in; everyone else sees what it holds and what to take care about.
 * The warnings are shown to everyone: safety is never behind a paywall.
 */
export function RoutePackSection({ event }: { event: Event }) {
  const t = useTheme();
  const { userId, profile } = useAuth();
  const on = event.route_pack && hasPack(event.route_key);
  const preview = useRoutePackPreview(event.id, on);
  if (!on || !preview.data) return null;
  const p = preview.data;
  const s = eventState(event, userId);
  const inside = s.isGoing || s.isGuide || !!profile?.is_staff;

  return (
    <View style={{ gap: space[4] }}>
      <SectionTitle sub={p.summary}>Route Pack</SectionTitle>
      <Card style={{ padding: space[5], gap: space[3] }}>
        <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center', flexWrap: 'wrap' }}>
          <Badge label="Route Pack included" tone="accent" />
          {checkState(p) === 'checked' ? <Badge label="Checked" tone="green" /> : <Badge label={checkState(p) === 'stale' ? 'May be out of date' : 'Draft'} tone={checkState(p) === 'stale' ? 'amber' : 'neutral'} />}
        </View>
        <T>
          A map of the trail that works with no signal, {p.teahouses} teahouses with phone numbers,
          {p.checkpoints ? ' where permits are checked,' : ''} the climbs and descents day by day, and what to watch out for.
        </T>
        <View style={{ gap: 2 }}>
          {p.days.map((d) => (
            <T key={d.day} v="small" tone="text2">
              Day {d.day}: {d.from} → {d.to}
            </T>
          ))}
        </View>
        {inside ? (
          <Button label="Open the Route Pack" onPress={() => router.push(`/pack/${event.id}`)} full />
        ) : (
          <View style={{ backgroundColor: t.pill, borderRadius: radius.md, padding: space[3] }}>
            <T v="small" tone="text2">
              The map and teahouses open for everyone going on this trek.
            </T>
          </View>
        )}
      </Card>
      <View style={{ gap: space[2] }}>
        <T v="h3">Take care on this route</T>
        <Warnings warnings={p.warnings} />
      </View>
    </View>
  );
}

const LEVEL = { danger: { tone: 'red', bg: 'redBg' }, caution: { tone: 'amber', bg: 'amberBg' }, info: { tone: 'text', bg: 'pill' } } as const;

export function Warnings({ warnings, onPick }: { warnings: Warning[]; onPick?: (placeId: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ gap: space[3] }}>
      {warnings.map((w) => (
        <Pressable key={w.id} disabled={!w.place || !onPick} onPress={() => w.place && onPick?.(w.place)}>
          <View style={{ backgroundColor: t[LEVEL[w.level].bg], borderRadius: radius.md, padding: space[4], gap: 2 }}>
            <T v="strong" tone={LEVEL[w.level].tone}>
              {w.title}
            </T>
            <T v="small" tone="text2">
              {w.body}
            </T>
            {w.place && onPick ? (
              <T v="small" tone="text3">
                Show on the map
              </T>
            ) : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}
