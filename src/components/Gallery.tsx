import { Image, type ImageProps } from 'expo-image';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { useTheme } from '@/theme';

import { Poster } from './Poster';

type PosterEvent = Parameters<typeof Poster>[0]['event'];

/**
 * Phones: the poster, then more pictures of the region, full width and
 * swipeable, with a dot for each. Wide screens show them as a mosaic instead.
 */
export function Gallery({ event, photos }: { event: PosterEvent; photos: { key: string; source: ImageProps['source'] }[] }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const [at, setAt] = useState(0);
  const h = Math.min(380, Math.round(w * 0.9));
  const count = photos.length + 1;

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ gap: 10 }}>
      {w > 0 ? (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / w))}
          accessibilityLabel={`${count} pictures. Swipe for more.`}
          style={{ width: w, height: h }}>
          <View style={{ width: w, height: h, alignItems: 'center' }}>
            <Poster event={event} style={{ height: h }} />
          </View>
          {photos.map((p) => (
            <Image key={p.key} source={p.source} style={{ width: w, height: h, borderRadius: 4 }} contentFit="cover" accessibilityIgnoresInvertColors />
          ))}
        </ScrollView>
      ) : (
        <View style={{ height: 1 }} />
      )}
      {count > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: count }, (_, i) => (
            <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === at ? t.text : t.border }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
