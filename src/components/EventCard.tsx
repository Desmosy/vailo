import { PaceBadge } from '@/components/TrekPlan';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { region } from '@/lib/catalog';
import { spotsLabel, eventState } from '@/lib/event';
import type { Event } from '@/lib/types';
import { lift, useTheme, web } from '@/theme';

import { Poster } from './Poster';
import { SaveButton } from './EventDetails';
import { AvatarStack, Badge, T } from './ui';

/**
 * The one event card used everywhere: poster, then name, where, and who is
 * going. `width` fixes it for shelves; without it the card fills its column.
 */
export function EventCard({ event, width }: { event: Event; width?: number }) {
  const t = useTheme();
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const spots = spotsLabel(s.spotsLeft);
  const [hovered, setHovered] = useState(false);

  const mine = s.isHost ? (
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
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={event.title}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.card, width ? { width } : null])}>
        <View
          style={[
            { transform: [{ translateY: hovered ? -3 : 0 }] },
            hovered ? lift : null,
            web({ transitionProperty: 'transform, box-shadow', transitionDuration: '160ms' }),
          ]}>
          <Poster event={event} />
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
              {s.going.length} going{spots ? ` · ${spots.toLowerCase()}` : ''}
            </T>
          </View>
          {mine || event.women_only || event.pace ? (
            <View style={{ marginTop: 4, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {mine}
              <PaceBadge pace={event.pace} />
              {event.women_only ? <Badge label="Women only" tone="accent" /> : null}
            </View>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
});
