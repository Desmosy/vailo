import { View } from 'react-native';

import type { Trek } from '@/lib/types';
import { space, useLayoutWidth } from '@/theme';

import { TrekCard } from './TrekCard';

/** Responsive grid of trek cards: two columns on phones, up to `max` on desktop. */
export function TrekGrid({ treks, max = 6 }: { treks: Trek[]; max?: number }) {
  const width = useLayoutWidth();
  const cols = Math.min(max, width >= 1500 ? 6 : width >= 1180 ? 5 : width >= 900 ? 4 : width >= 620 ? 3 : 2);
  const gap = space[4];

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2, rowGap: space[6] }}>
      {treks.map((trek) => (
        <View key={trek.id} style={{ width: `${100 / cols}%`, paddingHorizontal: gap / 2 }}>
          <TrekCard trek={trek} />
        </View>
      ))}
    </View>
  );
}
