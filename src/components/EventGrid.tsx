import { View } from 'react-native';

import type { Event } from '@/lib/types';
import { space, useLayoutWidth } from '@/theme';

import { EventCard } from './EventCard';

/** Responsive grid of event cards: two columns on phones, up to `max` on desktop. */
export function EventGrid({ events, max = 6 }: { events: Event[]; max?: number }) {
  const width = useLayoutWidth();
  const cols = Math.min(max, width >= 1500 ? 6 : width >= 1180 ? 5 : width >= 900 ? 4 : width >= 620 ? 3 : 2);
  const gap = space[4];

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2, rowGap: space[6] }}>
      {events.map((event) => (
        <View key={event.id} style={{ width: `${100 / cols}%`, paddingHorizontal: gap / 2 }}>
          <EventCard event={event} />
        </View>
      ))}
    </View>
  );
}
