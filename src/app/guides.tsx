import type { Metadata } from 'expo-router/server';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Avatar, Badge, Button, Card, Chip, Empty, ErrorNote, Loading, T } from '@/components/ui';
import { useGuideDirectory, useHostedEvents, useInviteGuide } from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { REGIONS, ROUTES, region as regionOf } from '@/lib/catalog';
import { compactRange, today } from '@/lib/format';
import type { DirectoryGuide, Event, Region } from '@/lib/types';
import { space, useWide } from '@/theme';

export function generateMetadata(): Metadata {
  return {
    title: 'Licensed trekking guides · Synoh',
    description: 'Licensed trekking guides in Nepal, with the regions they know, the languages they speak, and reviews from the groups they have walked with.',
    alternates: { canonical: 'https://synoh.app/guides' },
  };
}

/** The public Guide directory: opted in, with an account and a licence our team has checked. */
export default function Guides() {
  const wide = useWide();
  const { userId } = useAuth();
  // A Host can narrow the list to guides free on one of their treks' dates.
  const hosted = useHostedEvents(userId ?? '');
  const mine = userId
    ? (hosted.data ?? []).filter((e) => e.status === 'open' && e.guide_slot === 'open' && e.start_date > today())
    : [];
  const [forTrek, setForTrek] = useState<Event | null>(null);
  const guides = useGuideDirectory(forTrek ? { start: forTrek.start_date, end: forTrek.end_date } : null);
  const [region, setRegion] = useState<Region | 'all'>('all');
  const all = guides.data ?? [];
  const shown = region === 'all' ? all : all.filter((g) => g.regions.includes(region));

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Guides" />
      <Page maxWidth={900}>
        <View style={{ gap: space[6], paddingTop: wide ? space[8] : space[2] }}>
          <View style={{ gap: space[3] }}>
            <T v="h1" accessibilityRole="header">
              Licensed guides
            </T>
            <T v="lead" tone="text2">
              Guides who chose to be listed. Our team has checked each one&apos;s trekking licence. That is all a check means: talk to them
              and read their reviews before you trek together.
            </T>
          </View>
          <Card style={{ padding: space[5], gap: space[2], flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'flex-start', justifyContent: 'space-between' }}>
            <View style={{ gap: 2, flexShrink: 1 }}>
              <T v="strong">Are you a licensed guide?</T>
              <T v="small" tone="text2">Add your licence. Then you can offer to guide treks, and Hosts can invite you.</T>
            </View>
            <Button label="Join as a guide" size="sm" variant="secondary" onPress={() => router.push('/guide')} />
          </Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            <Chip label="All regions" selected={region === 'all'} onPress={() => setRegion('all')} />
            {REGIONS.map((r) => (
              <Chip key={r.id} label={r.short} selected={region === r.id} onPress={() => setRegion(r.id)} />
            ))}
          </View>
          {mine.length ? (
            <View style={{ gap: space[2] }}>
              <T v="label">Free on your trek&apos;s dates</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
                <Chip label="Any dates" selected={!forTrek} onPress={() => setForTrek(null)} />
                {mine.map((e) => (
                  <Chip key={e.id} label={`${e.title} · ${compactRange(e.start_date, e.end_date)}`} selected={forTrek?.id === e.id} onPress={() => setForTrek(e)} />
                ))}
              </View>
            </View>
          ) : null}
          {guides.isLoading ? (
            <Loading />
          ) : guides.error ? (
            <ErrorNote message={`Could not load guides. ${guides.error.message}`} />
          ) : shown.length === 0 ? (
            <Empty
              title={forTrek ? 'No listed guides are free on those dates' : all.length ? 'No guides listed here yet' : 'No guides listed yet'}
              body="Once a guide's licence is checked, they can list themselves here."
            />
          ) : (
            <View style={{ gap: space[4] }}>
              {shown.map((g) => (
                <GuideEntry key={g.id} guide={g} />
              ))}
            </View>
          )}
        </View>
      </Page>
    </View>
  );
}

/** "8 years guiding · up to 5,364 m · usually $30 a day" */
function portfolioLine(g: DirectoryGuide) {
  return [
    g.years_guiding != null ? `${g.years_guiding} year${g.years_guiding === 1 ? '' : 's'} guiding` : null,
    g.max_altitude_m ? `up to ${g.max_altitude_m.toLocaleString()} m` : null,
    g.day_rate_usd ? `usually $${g.day_rate_usd} a day` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function GuideEntry({ guide }: { guide: DirectoryGuide }) {
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const [offering, setOffering] = useState(false);
  const first = guide.name.split(' ')[0];
  const isMe = userId === guide.profile_id;

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ flexDirection: 'row', gap: space[4], alignItems: 'center' }}>
        <Link href={`/u/${guide.profile_id}`} asChild>
          <Pressable accessibilityRole="link" accessibilityLabel={`${guide.name}'s profile`}>
            <Avatar person={{ id: guide.profile_id, name: guide.name, avatar_url: guide.avatar_url }} size={64} />
          </Pressable>
        </Link>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
            <T v="h3">{guide.name}</T>
            <Badge label="Licence checked" tone="green" />
          </View>
          <T v="small" tone="text2">
            {[
              guide.regions.length ? guide.regions.map((r) => regionOf(r).short).join(', ') : null,
              guide.languages.length ? guide.languages.join(', ') : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Nepal'}
          </T>
          {portfolioLine(guide) ? <T v="small" tone="text2">{portfolioLine(guide)}</T> : null}
          <T v="small" tone="text3">
            {guide.completed === 1 ? '1 trek completed' : `${guide.completed} treks completed`}
            {guide.reviews ? ` · ${guide.would_again} of ${guide.reviews} would trek with ${first} again` : ' · no reviews yet'}
          </T>
        </View>
      </View>
      {guide.about ? <T>{guide.about}</T> : null}
      {guide.routes.length ? (
        <T v="small" tone="text2">Knows {ROUTES.filter((r) => guide.routes.includes(r.key)).map((r) => r.name).join(', ')}</T>
      ) : null}
      {guide.certificates.length ? <T v="small" tone="text2">Certificates (self-declared): {guide.certificates.join(', ')}</T> : null}
      {isMe ? null : offering ? (
        <OfferPlace guide={guide} onClose={() => setOffering(false)} />
      ) : (
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          <Button label="Offer a place on my trek" size="sm" onPress={() => requireAuth(() => setOffering(true))} />
          <Button label="Message" size="sm" variant="secondary" onPress={() => requireAuth(() => router.push(`/chat/dm/${guide.profile_id}`))} />
        </View>
      )}
    </Card>
  );
}

/** Pick one of your upcoming treks with an open guide place, and send this Guide a Guide Offer for it. */
function OfferPlace({ guide, onClose }: { guide: DirectoryGuide; onClose: () => void }) {
  const { userId } = useAuth();
  const hosted = useHostedEvents(userId ?? '');
  const open = (hosted.data ?? []).filter(
    (e) =>
      e.status === 'open' &&
      e.start_date > today() &&
      e.guide_slot === 'open' &&
      !e.guide_assignment &&
      (!e.female_guide_only || guide.gender === 'woman'),
  );

  if (hosted.isLoading) return <Loading />;
  return (
    <View style={{ gap: space[2] }}>
      {open.length === 0 ? (
        <T tone="text2">None of your upcoming treks has a free guide place. Host a trek and keep a place for a guide, then come back.</T>
      ) : (
        <>
          <T v="label">Which trek?</T>
          {open.map((e) => (
            <OfferLine key={e.id} event={e} guide={guide} />
          ))}
        </>
      )}
      <Button label="Close" size="sm" variant="ghost" onPress={onClose} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

function OfferLine({ event, guide }: { event: Event; guide: DirectoryGuide }) {
  const invite = useInviteGuide(event.id);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
        <T style={{ flex: 1 }} numberOfLines={1}>
          {event.title} · {compactRange(event.start_date, event.end_date)}
        </T>
        {invite.isSuccess ? (
          <Badge label="Offer sent" tone="green" />
        ) : (
          <Button
            label="Send offer"
            size="sm"
            variant="secondary"
            loading={invite.isPending}
            onPress={() => invite.mutate({ licence: guide.licence_number, name: guide.name, phone: '', rate: null })}
          />
        )}
      </View>
      <ErrorNote message={invite.error?.message} />
    </View>
  );
}
