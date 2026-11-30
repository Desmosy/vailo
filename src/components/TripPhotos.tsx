import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useEventPhotos } from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { radius, space, useTheme } from '@/theme';

import { artSource } from './Cover';
import { Button, SectionTitle, T } from './ui';

/**
 * Photos people posted to the feed and tagged with this trek. The feed is for
 * members, so signed-out visitors only see how many there are.
 */
export function TripPhotos({ eventId }: { eventId: string }) {
  const t = useTheme();
  const { userId, profile, ready } = useAuth();
  const requireAuth = useRequireAuth();
  const signedIn = ready && !!userId && !!profile;
  const { count, posts } = useEventPhotos(eventId, signedIn);

  const n = count.data ?? 0;
  if (!n) return null;
  const label = n === 1 ? '1 photo from people who went' : `${n} photos from people who went`;

  if (!signedIn) {
    return (
      <View>
        <SectionTitle>Photos from the trail</SectionTitle>
        <View style={styles.row}>
          {Array.from({ length: Math.min(n, 4) }, (_, i) => (
            <View key={i} style={[styles.tile, { backgroundColor: t.pill, opacity: 1 - i * 0.15 }]} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3], marginTop: space[3], flexWrap: 'wrap' }}>
          <T tone="text2">{label}. Sign in to see them.</T>
          <Button label="Sign in" size="sm" variant="secondary" onPress={() => requireAuth(() => {})} />
        </View>
      </View>
    );
  }

  const list = posts.data ?? [];
  return (
    <View>
      <SectionTitle sub={label}>Photos from the trail</SectionTitle>
      <View style={styles.row}>
        {list.map((p) => (
          <Link key={p.id} href={`/u/${p.user_id}`} asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={`Photo by ${p.author.name}${p.caption ? `: ${p.caption}` : ''}`} style={styles.cell}>
              <Image source={artSource(p.image)} style={[styles.tile, { backgroundColor: t.pill }]} contentFit="cover" transition={150} />
              <T v="small" tone="text2" numberOfLines={1}>
                {p.author.name.split(' ')[0]}
              </T>
            </Pressable>
          </Link>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  cell: { width: 120, gap: 4 },
  tile: { width: 120, height: 120, borderRadius: radius.md },
});
