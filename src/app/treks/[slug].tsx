import type { Metadata } from 'expo-router/server';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { EventGrid } from '@/components/EventGrid';
import { JsonLd } from '@/components/JsonLd';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, Empty, Loading, SectionTitle, T } from '@/components/ui';
import { routeDescription, routePageBySlug, routePages, routeQuestions, routeTitle } from '@/content/routePages';
import { useEvents } from '@/lib/api';
import { DIFFICULTY, region as regionOf } from '@/lib/catalog';
import { space, useWide } from '@/theme';

/** One page per Route with a published Article, in the static web build. */
export async function generateStaticParams(): Promise<Record<string, string>[]> {
  return routePages().map((p) => ({ slug: p.slug }));
}

export function generateMetadata(_req: unknown, params: { slug?: string }): Metadata {
  const page = params?.slug ? routePageBySlug(params.slug) : undefined;
  if (!page) return { title: 'Trek not found · Synoh' };
  return {
    title: `${routeTitle(page.route)} · Synoh`,
    description: routeDescription(page.route),
    alternates: { canonical: `https://synoh.app/treks/${page.slug}` },
  };
}

/**
 * A Route's lasting page: "Mardi Himal trek, find a group". The words are built
 * into the page for search engines; the open treks load when someone visits.
 */
export default function RoutePage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const wide = useWide();
  const page = routePageBySlug(slug);
  const events = useEvents();

  if (!page) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Treks" />
        <Page>
          <Empty title="Trek not found" body="It may have moved." action={<Button label="All treks" onPress={() => router.replace('/treks')} />} />
        </Page>
      </View>
    );
  }

  const { route, article } = page;
  const questions = routeQuestions(route);
  const open = (events.data ?? []).filter((e) => e.route_key === route.key);
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: questions.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };

  return (
    <View style={{ flex: 1 }}>
      <JsonLd data={faq} />
      <TopBar back title={route.name} tabTitle={routeTitle(route)} />
      <Page maxWidth={1100}>
        <View style={{ gap: space[8], paddingTop: wide ? space[8] : space[2] }}>
          <View style={{ gap: space[3], maxWidth: 760 }}>
            <T v="eyebrow" tone="text3">{regionOf(route.region).name} · Nepal</T>
            <T v={wide ? 'display' : 'h1'} accessibilityRole="header">{routeTitle(route)}</T>
            <T v="lead" tone="text2">
              {route.name} is {route.days === 1 ? 'a day' : `about ${route.days} days`} from {route.start_point}, up to{' '}
              {route.max_altitude_m.toLocaleString('en-US')} m, and {DIFFICULTY[route.difficulty].label.toLowerCase()}. On Synoh you can ask to
              join a group already going, or post your own dates and let other trekkers ask to join you.
            </T>
            <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap', marginTop: space[2] }}>
              <Button label={`Host ${an(route.name)} trek`} onPress={() => router.push('/create')} />
              <Link href={`/blog/${article.slug}`} asChild>
                <Button variant="secondary" label={`Read the ${route.name} guide`} />
              </Link>
            </View>
          </View>

          <View style={{ gap: space[4] }}>
            <SectionTitle sub="Groups with dates set. Ask to join and the host decides.">{`Groups going on ${route.name}`}</SectionTitle>
            {events.isLoading ? <Loading /> : open.length ? <EventGrid events={open} /> : (
              <Card style={{ padding: space[5], gap: space[2] }}>
                <T v="h3">No open treks yet</T>
                <T tone="text2">Be the first. Post your dates and people looking for {an(route.name)} group can ask to join you.</T>
                <Button label="Host one" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/create')} />
              </Card>
            )}
          </View>

          <View style={{ gap: space[4], maxWidth: 760 }}>
            <SectionTitle>{`${route.name} at a glance`}</SectionTitle>
            <T>
              Usual overnight stops: {route.stops.map(([place, m]) => `${place} (${m.toLocaleString('en-US')} m)`).join(', ')}.
            </T>
            <T>Permits: {route.permits.join(', ')}.</T>
            <T>Guides: {route.guide}</T>
          </View>

          <View style={{ gap: space[4], maxWidth: 760 }}>
            <SectionTitle>Questions people ask</SectionTitle>
            {questions.map(({ q, a }) => (
              <View key={q} style={{ gap: space[1] }}>
                <T v="h3" accessibilityRole="header">{q}</T>
                <T tone="text2">{a}</T>
              </View>
            ))}
          </View>

          <View style={{ gap: space[3] }}>
            <SectionTitle>More treks in Nepal</SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
              {routePages().filter((p) => p.slug !== page.slug).map((p) => (
                <Link key={p.slug} href={`/treks/${p.slug}`}>
                  <T tone="text2" style={{ textDecorationLine: 'underline' }}>{p.route.name}</T>
                </Link>
              ))}
            </View>
          </View>
        </View>
      </Page>
    </View>
  );
}

/** "a Poon Hill", "an Everest Base Camp". */
function an(name: string) {
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
}
