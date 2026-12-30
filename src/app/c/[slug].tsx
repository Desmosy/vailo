import { Link, router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { CompanyLogo, CompanyPicture } from '@/components/CompanyMedia';
import { CompanyReviewList } from '@/components/CompanyReviewList';
import { EventGrid } from '@/components/EventGrid';
import { LicenceBadge } from '@/components/GuideSection';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Badge, Button, Card, Empty, Loading, SectionTitle, T, VerifiedTick } from '@/components/ui';
import { useCompany, useCompanyGuides, useCompanyTreks, useMyCompanies } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/format';
import { space, useWide } from '@/theme';

/** A trekking company's public page: who they are, their Guides and their treks. */
export default function CompanyPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const wide = useWide();
  const { userId } = useAuth();
  const company = useCompany(slug);
  const c = company.data ?? null;
  const guides = useCompanyGuides(c?.id ?? null);
  const treks = useCompanyTreks(c?.id ?? null);
  const mine = useMyCompanies(userId);
  const manages = !!c && (mine.data ?? []).some((m) => m.id === c.id);

  if (company.isLoading) return <Loading />;
  if (!c) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Company" />
        <Page>
          <Empty title="Company not found" body="It may have moved or been removed." action={<Button label="All companies" onPress={() => router.replace('/companies')} />} />
        </Page>
      </View>
    );
  }

  const first = today();
  const upcoming = [...(treks.data?.posted ?? []), ...(treks.data?.guided ?? [])]
    .filter((e, i, all) => e.status === 'open' && e.start_date > first && all.findIndex((x) => x.id === e.id) === i)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const shownGuides = (guides.data ?? []).filter((g) => g.confirmed_at || !g.guide.profile_id);

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title={c.name} />
      <Page maxWidth={1100}>
        {/* Wide: the company, its treks and guides on the left; the picture and
            reviews in a column on the right from the very top. Phone: the picture
            as a banner first, then the company, treks, guides and reviews. */}
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? space[8] : space[6], alignItems: 'flex-start', paddingTop: wide ? space[6] : space[2] }}>
          {wide ? null : <CompanyPicture company={c} banner />}
          <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%', gap: space[6] }}>
            <View style={{ gap: space[2] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], flexWrap: 'wrap' }}>
                <CompanyLogo company={c} size={64} />
                <T v="h1" accessibilityRole="header">{c.name}</T>
                {c.verified_at ? <VerifiedTick size={22} what="this company's registration" /> : null}
              </View>
              <T tone="text2">
                Trekking company{c.verified_at ? ' · registration checked by Synoh' : ''}
              </T>
              {c.removed_at ? <Badge label="Removed by Synoh" tone="red" /> : null}
              {c.about ? <T style={{ marginTop: space[2] }}>{c.about}</T> : null}
              <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap', marginTop: space[2] }}>
                {c.phone ? <Button variant="secondary" size="sm" label={`Call ${c.phone}`} onPress={() => Linking.openURL(`tel:${c.phone.replace(/\s/g, '')}`)} /> : null}
                {c.website ? <Button variant="secondary" size="sm" label="Website" onPress={() => Linking.openURL(c.website!)} /> : null}
                {c.social_url ? <Button variant="secondary" size="sm" label={socialLabel(c.social_url)} onPress={() => Linking.openURL(c.social_url!)} /> : null}
                {manages ? <Button size="sm" label="Manage company" onPress={() => router.push(`/company/${c.id}`)} /> : null}
              </View>
            </View>

            <View style={{ gap: space[4] }}>
              <SectionTitle sub="Treks this company posted, or guides with them.">Upcoming treks</SectionTitle>
              {treks.isLoading ? <Loading /> : upcoming.length ? <EventGrid events={upcoming} /> : (
                <T tone="text2">No upcoming treks right now.</T>
              )}
            </View>

            <View style={{ gap: space[4] }}>
              <SectionTitle sub="Licensed guides who work with this company.">Guides</SectionTitle>
              {shownGuides.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
                  {shownGuides.map((g) => (
                    <Card key={g.guide_id} style={{ padding: space[5], gap: space[2], width: wide ? 250 : '100%' }}>
                      <T v="h3">{g.guide.name}</T>
                      <LicenceBadge guide={g.guide} />
                      {g.guide.profile_id ? (
                        <Link href={`/u/${g.guide.profile_id}`}><T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>Profile</T></Link>
                      ) : null}
                    </Card>
                  ))}
                </View>
              ) : (
                <T tone="text2">No guides listed yet.</T>
              )}
            </View>
          </View>
          {/* The side column: profile picture, reviews below it. */}
          <View style={{ width: wide ? 380 : '100%', gap: space[6] }}>
            {wide ? <CompanyPicture company={c} /> : null}
            <CompanyReviewList companyId={c.id} />
          </View>
        </View>
      </Page>
    </View>
  );
}

function socialLabel(url: string) {
  if (/facebook\.com|fb\.com/i.test(url)) return 'Facebook';
  if (/instagram\.com/i.test(url)) return 'Instagram';
  if (/tiktok\.com/i.test(url)) return 'TikTok';
  if (/youtube\.com|youtu\.be/i.test(url)) return 'YouTube';
  return 'Social page';
}
