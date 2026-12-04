import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import type { Region } from '@/lib/types';
import { radius as r, useTheme } from '@/theme';

/**
 * The poster library. Every picture is a real photograph of the region,
 * shared under an open licence on Wikimedia Commons. Authors and licences are
 * listed on the credits page from assets/photos/credits.json.
 */
export const LIBRARY: { key: string; region: Region; source: number }[] = [
  { key: 'everest-1', region: 'everest', source: require('@/assets/photos/everest-1.jpg') },
  { key: 'everest-2', region: 'everest', source: require('@/assets/photos/everest-2.jpg') },
  { key: 'everest-3', region: 'everest', source: require('@/assets/photos/everest-3.jpg') },
  { key: 'everest-4', region: 'everest', source: require('@/assets/photos/everest-4.jpg') },
  { key: 'annapurna-1', region: 'annapurna', source: require('@/assets/photos/annapurna-1.jpg') },
  { key: 'annapurna-2', region: 'annapurna', source: require('@/assets/photos/annapurna-2.jpg') },
  { key: 'annapurna-3', region: 'annapurna', source: require('@/assets/photos/annapurna-3.jpg') },
  { key: 'annapurna-4', region: 'annapurna', source: require('@/assets/photos/annapurna-4.jpg') },
  { key: 'annapurna-5', region: 'annapurna', source: require('@/assets/photos/annapurna-5.jpg') },
  { key: 'langtang-1', region: 'langtang', source: require('@/assets/photos/langtang-1.jpg') },
  { key: 'langtang-2', region: 'langtang', source: require('@/assets/photos/langtang-2.jpg') },
  { key: 'langtang-3', region: 'langtang', source: require('@/assets/photos/langtang-3.jpg') },
  { key: 'langtang-4', region: 'langtang', source: require('@/assets/photos/langtang-4.jpg') },
  { key: 'manaslu-1', region: 'manaslu', source: require('@/assets/photos/manaslu-1.jpg') },
  { key: 'manaslu-2', region: 'manaslu', source: require('@/assets/photos/manaslu-2.jpg') },
  { key: 'manaslu-3', region: 'manaslu', source: require('@/assets/photos/manaslu-3.jpg') },
  { key: 'manaslu-4', region: 'manaslu', source: require('@/assets/photos/manaslu-4.jpg') },
  { key: 'mustang-1', region: 'mustang', source: require('@/assets/photos/mustang-1.jpg') },
  { key: 'mustang-2', region: 'mustang', source: require('@/assets/photos/mustang-2.jpg') },
  { key: 'mustang-3', region: 'mustang', source: require('@/assets/photos/mustang-3.jpg') },
  { key: 'mustang-4', region: 'mustang', source: require('@/assets/photos/mustang-4.jpg') },
  { key: 'kathmandu-1', region: 'kathmandu', source: require('@/assets/photos/kathmandu-1.jpg') },
  { key: 'kathmandu-2', region: 'kathmandu', source: require('@/assets/photos/kathmandu-2.jpg') },
  { key: 'kathmandu-3', region: 'kathmandu', source: require('@/assets/photos/kathmandu-3.jpg') },
  { key: 'other-1', region: 'other', source: require('@/assets/photos/other-1.jpg') },
  { key: 'other-2', region: 'other', source: require('@/assets/photos/other-2.jpg') },
  { key: 'other-3', region: 'other', source: require('@/assets/photos/other-3.jpg') },
];

/** Edward Lear, Kangchenjunga from Darjeeling, 1879. Public domain. */
export const HERO = require('@/assets/photos/hero.jpg') as number;

const byKey = new Map(LIBRARY.map((p) => [p.key, p.source]));

/**
 * Which picture an event shows. `cover_url` is either a library pick stored as
 * "art:<key>", a photo the host uploaded, or empty, in which case the event's
 * seed picks one of its region's pictures so it never changes.
 */
export function coverSource(region: Region, seed: number, url?: string | null): number | string {
  if (url?.startsWith('art:')) return byKey.get(url.slice(4)) ?? LIBRARY[0].source;
  if (url) return url;
  const set = LIBRARY.filter((p) => p.region === region);
  return (set.length ? set : LIBRARY)[Math.abs(seed) % (set.length || LIBRARY.length)].source;
}

/** Turn a stored picture reference into something an image can show. */
export function artSource(ref: string): number | string {
  return ref.startsWith('art:') ? (byKey.get(ref.slice(4)) ?? LIBRARY[0].source) : ref;
}

export function regionPicture(region: Region) {
  return LIBRARY.find((p) => p.region === region)?.source ?? LIBRARY[0].source;
}

export function Cover({
  region,
  seed,
  url,
  radius = r.lg,
  aspect = 4 / 3,
  style,
}: {
  region: Region;
  seed: number;
  url?: string | null;
  radius?: number;
  aspect?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <View style={[{ aspectRatio: aspect, borderRadius: radius, overflow: 'hidden', backgroundColor: t.border }, style]}>
      <Image source={coverSource(region, seed, url)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
    </View>
  );
}
