import type { Metadata } from 'expo-router/server';
import { Link, router } from 'expo-router';
import { View } from 'react-native';

import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, T } from '@/components/ui';
import { routePages } from '@/content/routePages';
import { useEvents } from '@/lib/api';
import { DIFFICULTY, region as regionOf } from '@/lib/catalog';
import { space, useWide } from '@/theme';

export function generateMetadata(): Metadata {
  return {
    title: 'Treks and hikes in Nepal: join a group or find a trekking partner · Synoh',
    description:
      'Popular treks and hikes in Nepal, from Everest Base Camp to Poon Hill and Mardi Himal. Join a group already going, or post your dates and find people to trek with.',
    alternates: { canonical: 'https://synoh.app/treks' },
  };
}

/** Every Route page, for people searching for a trek or hike in Nepal. */
export default function Treks() {
  const wide = useWide();
  const events = useEvents();
  const counts = new Map<string, number>();
  for (const e of events.data ?? []) if (e.route_key) counts.set(e.route_key, (counts.get(e.route_key) ?? 0) + 1);

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Treks in Nepal" />
      <Page maxWidth={1100}>
        <View style={{ gap: space[8], paddingTop: wide ? space[8] : space[2] }}>
          <View style={{ gap: space[3], maxWidth: 760 }}>
            <T v={wide ? 'display' : 'h1'} accessibilityRole="header">Treks and hikes in Nepal</T>
            <T v="lead" tone="text2">
              Find people to hike and trek with in Nepal. Pick a trek to see the groups going, the permits and whether you need a
              guide, or post your own dates and let others ask to join you.
            </T>
            <Button label="Host a trek" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/create')} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[4] }}>
            {routePages().map(({ slug, route }) => {
              const n = counts.get(route.key) ?? 0;
              return (
                <Link key={slug} href={`/treks/${slug}`} asChild>
                  <Card style={{ padding: space[5], gap: space[1], width: wide ? 330 : '100%' }}>
                    <T v="h3">{route.name}</T>
                    <T tone="text2">
                      {regionOf(route.region).name} · {route.days === 1 ? '1 day' : `about ${route.days} days`} · up to{' '}
                      {route.max_altitude_m.toLocaleString('en-US')} m · {DIFFICULTY[route.difficulty].label.toLowerCase()}
                    </T>
                    <T v="small" tone={n ? 'green' : 'text3'}>{n ? `${n} group${n === 1 ? '' : 's'} going` : 'No groups yet'}</T>
                  </Card>
                </Link>
              );
            })}
          </View>
        </View>
      </Page>
    </View>
  );
}
