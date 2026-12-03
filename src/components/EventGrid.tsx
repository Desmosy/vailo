import { useState } from 'react';
import { View } from 'react-native';

import type { Event } from '@/lib/types';
import { space, useLayoutWidth } from '@/theme';

import { EventCard } from './EventCard';
import { Enter, stagger } from './Motion';

/** Responsive grid of event cards: two columns on phones, up to `max` on desktop. */
export function EventGrid({ events, max = 6, onHover }: { events: Event[]; max?: number; onHover?: (id: string | null) => void }) {
  const width = useLayoutWidth();
  const cols = Math.min(max, width >= 1500 ? 6 : width >= 1180 ? 5 : width >= 900 ? 4 : width >= 620 ? 3 : 2);
  const gap = space[4];
  // Only the cards that were there when the grid first appeared get an entrance. Cards that
  // show up later come from a filter change, which happens too often to animate.
  const [first] = useState(() => new Map(events.map((e, i) => [e.id, i])));

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2, rowGap: space[6] }}>
      {events.map((event) => (
        <View key={event.id} style={{ width: `${100 / cols}%`, paddingHorizontal: gap / 2 }}>
          {first.has(event.id) ? (
            <Enter delay={stagger(first.get(event.id)!)}>
              <EventCard event={event} onHover={onHover} />
            </Enter>
          ) : (
            <EventCard event={event} onHover={onHover} />
          )}
        </View>
      ))}
    </View>
  );
}
