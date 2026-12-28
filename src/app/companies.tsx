import type { Metadata } from 'expo-router/server';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { CompanyLogo } from '@/components/CompanyMedia';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, Loading, T, VerifiedTick } from '@/components/ui';
import { useCompanies, useMyCompanies } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space, useWide } from '@/theme';

export function generateMetadata(): Metadata {
  return {
    title: 'Trekking companies in Nepal · Synoh',
    description: 'Trekking companies on Synoh, with their licensed guides and upcoming group treks. A tick means we checked the company is registered.',
    alternates: { canonical: 'https://synoh.app/companies' },
  };
}

/** Every trekking company on Synoh. */
export default function Companies() {
  const wide = useWide();
  const { userId } = useAuth();
  const companies = useCompanies();
  const mine = useMyCompanies(userId);

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Companies" />
      <Page maxWidth={1000}>
        <View style={{ gap: space[6], paddingTop: wide ? space[6] : space[2] }}>
          <View style={{ gap: space[2] }}>
            <T v="h1" accessibilityRole="header">Trekking companies in Nepal</T>
            <T tone="text2" v="lead">
              Companies on Synoh post group treks and offer their licensed guides and porters to treks. A tick means our team
              checked the company is registered.
            </T>
            <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap', marginTop: space[2] }}>
              <Button label="Add your company" onPress={() => router.push(userId ? '/company/new' : '/sign-in')} />
              {(mine.data ?? []).map((c) => (
                <Button key={c.id} variant="secondary" label={`Manage ${c.name}`} onPress={() => router.push(`/company/${c.id}`)} />
              ))}
            </View>
          </View>
          {companies.isLoading ? <Loading /> : (
            <View style={{ gap: space[3] }}>
              {(companies.data ?? []).map((c) => (
                <Pressable key={c.id} accessibilityRole="link" onPress={() => router.push(`/c/${c.slug}`)}>
                  <Card style={{ padding: space[5], flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
                    <CompanyLogo company={c} size={52} />
                    <View style={{ flex: 1, gap: space[1] }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                        <T v="h3">{c.name}</T>
                        {c.verified_at ? <VerifiedTick what="this company's registration" /> : null}
                      </View>
                      {c.about ? <T tone="text2" numberOfLines={2}>{c.about}</T> : null}
                    </View>
                  </Card>
                </Pressable>
              ))}
              {!companies.data?.length ? <T tone="text2">No companies yet. Be the first.</T> : null}
            </View>
          )}
        </View>
      </Page>
    </View>
  );
}
