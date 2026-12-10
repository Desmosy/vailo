import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { region } from '@/lib/catalog';
import { spotsLabel, eventState } from '@/lib/event';
import type { Event } from '@/lib/types';
import { dur, ease, lift, useTheme, web } from '@/theme';

import { Tap } from './Motion';
import { Poster } from './Poster';
import { SaveButton } from './EventDetails';
import { AvatarStack, Badge, T } from './ui';

/**
 * The one event card used everywhere: poster, then name, where, and who is
 * going. `width` fixes it for shelves; without it the card fills its column.
 */
export function EventCard({ event, width, onHover }: { event: Event; width?: number; onHover?: (id: string | null) => void }) {
  const t = useTheme();
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const spots = spotsLabel(s.spotsLeft);
  const [hovered, setHovered] = useState(false);

  // Cancelled comes first: the role on a cancelled trek no longer means anything.
  const mine = s.isCancelled ? (
    <Badge label="Cancelled" tone="red" />
  ) : s.isHost ? (
    <Badge label="Hosting" tone="blue" />
  ) : s.isGoing ? (
    <Badge label="Going" tone="green" />
  ) : s.isPending ? (
    <Badge label="Requested" tone="amber" />
  ) : s.isWaitlisted ? (
    <Badge label="Waitlist" tone="amber" />
  ) : null;

  return (
    <Link href={`/t/${event.id}`} asChild>
      <Tap
        scale={0.985}
        accessibilityRole="link"
        accessibilityLabel={event.title}
        onHoverIn={() => {
          setHovered(true);
          onHover?.(event.id);
        }}
        onHoverOut={() => {
          setHovered(false);
          onHover?.(null);
        }}
        style={StyleSheet.flatten([styles.card, width ? { width } : null])}>
        {/* Only transform and opacity change on hover, on their own layer, so the poster is never re-painted. */}
        <View
          style={[
            { transform: [{ translateY: hovered ? -3 : 0 }] },
            web({ willChange: 'transform', transitionProperty: 'transform', transitionDuration: `${dur.hover}ms`, transitionTimingFunction: ease.out }),
          ]}>
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: 4, opacity: hovered ? 1 : 0 },
              lift,
              web({ transitionProperty: 'opacity', transitionDuration: `${dur.hover}ms`, transitionTimingFunction: ease.out }),
            ]}
          />
          <Poster event={event} style={s.isCancelled ? { opacity: 0.5 } : undefined} />
        </View>
        <View style={{ gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
            <T v="h3" numberOfLines={2} style={{ flex: 1 }}>
              {event.title}
            </T>
            <SaveButton eventId={event.id} bare />
          </View>
          <T v="small" tone="text2" numberOfLines={1}>
            From {event.start_point} · {region(event.region).short}
          </T>
          <View style={styles.meta}>
            <AvatarStack people={s.going.map((m) => m.profile)} ring={t.bg} max={3} size={20} />
            <T v="small" tone="text2" numberOfLines={1} style={{ flexShrink: 1 }}>
              {s.going.length} going{spots && !s.isCancelled ? ` · ${spots.toLowerCase()}` : ''}
            </T>
          </View>
          {mine || event.women_only ? (
            <View style={{ marginTop: 4, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {mine}
              {event.women_only ? <Badge label="Women only" tone="accent" /> : null}
            </View>
          ) : null}
        </View>
      </Tap>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
});
