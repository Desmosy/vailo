import type { Metadata } from 'expo-router/server';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { EventCard } from '@/components/EventCard';
import { Markdown } from '@/components/Markdown';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Badge, Button, Card, Empty, T } from '@/components/ui';
import { articleBySlug, visibleArticles } from '@/content/articles';
import { useEvents } from '@/lib/api';
import { DIFFICULTY, region as regionOf, routeOf } from '@/lib/catalog';
import { space, useWide } from '@/theme';

/** Drafts are readable only while developing; the static build has published Articles alone. */
const DRAFTS = __DEV__;

/** One page per published Article in the static web build (ADR 0003). */
export async function generateStaticParams(): Promise<Record<string, string>[]> {
  return visibleArticles(false).map((a) => ({ slug: a.slug }));
}

export function generateMetadata(_req: unknown, params: { slug?: string }): Metadata {
  const article = params?.slug ? articleBySlug(params.slug, DRAFTS) : undefined;
  if (!article) return { title: 'Article not found · Synoh' };
  return {
    title: `${article.title} · Synoh`,
    description: article.description,
    alternates: { canonical: `https://synoh.app/blog/${article.slug}` },
  };
}

export default function ArticlePage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const wide = useWide();
  const article = articleBySlug(slug, DRAFTS);
  const route = routeOf(article?.routeKey);

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Articles" />
      <Page maxWidth={820}>
        {!article ? (
          <Empty title="Article not found" body="It may have moved." action={<Button label="All articles" onPress={() => router.replace('/blog')} />} />
        ) : (
          <View style={{ gap: space[6], paddingTop: wide ? space[8] : space[2] }}>
            <View style={{ gap: space[3] }}>
              {article.status === 'draft' ? (
                <View style={{ alignSelf: 'flex-start' }}>
                  <Badge label="Draft: check the highlighted facts before publishing" tone="amber" />
                </View>
              ) : null}
              <T v="h1" accessibilityRole="header">
                {article.title}
              </T>
              <T v="lead" tone="text2">
                {article.description}
              </T>
              <T v="small" tone="text3">
                Facts checked {article.updated}
              </T>
            </View>
            {route ? (
              <Card style={{ padding: space[5], gap: space[2] }}>
                <T v="h3">{route.name} at a glance</T>
                <T tone="text2">
                  {regionOf(route.region).name} · {route.days === 1 ? '1 day' : `about ${route.days} days`} · highest point{' '}
                  {route.max_altitude_m.toLocaleString('en-US')} m · {DIFFICULTY[route.difficulty].label.toLowerCase()} · starts at {route.start_point}
                </T>
                {route.stops.length ? (
                  <T v="small" tone="text2">
                    Overnight stops: {route.stops.map(([place, m]) => `${place} (${m.toLocaleString('en-US')} m)`).join(', ')}
                  </T>
                ) : null}
                <T v="small" tone="text2">
                  Permits: {route.permits.join(', ')}. Rules change, so check before you go.
                </T>
              </Card>
            ) : null}
            <Markdown source={article.body} showChecks={article.status === 'draft'} />
            {route ? <OpenEvents routeKey={route.key} name={route.name} slug={article.slug} /> : null}
          </View>
        )}
      </Page>
    </View>
  );
}

/** The Route's open Events. Loaded in the browser, so the list is always current. */
function OpenEvents({ routeKey, name, slug }: { routeKey: string; name: string; slug: string }) {
  const events = useEvents();
  const open = (events.data ?? []).filter((e) => e.route_key === routeKey).slice(0, 6);
  return (
    <View style={{ gap: space[4], marginTop: space[4] }}>
      <T v="h2">Groups going on {name}</T>
      {events.isLoading ? null : open.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[4] }}>
          {open.map((e) => (
            <EventCard key={e.id} event={e} width={240} />
          ))}
        </View>
      ) : (
        <T tone="text2">Nobody has posted dates for this yet. Be the first, and let others join you.</T>
      )}
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Host this trek" onPress={() => router.push('/create')} />
        <Button label={`All ${name} groups`} variant="secondary" onPress={() => router.push(`/treks/${slug}`)} />
      </View>
    </View>
  );
}
