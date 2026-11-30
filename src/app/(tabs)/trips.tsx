import { router } from 'expo-router';
import { View } from 'react-native';

import { SignedOut } from '@/components/SignedOut';
import { TrekGrid } from '@/components/TrekGrid';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Button, Empty, Loading, T } from '@/components/ui';
import { useMyTreks, useSaved, useTreks } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/format';
import { space } from '@/theme';

export default function MyTreks() {
  const { userId, ready } = useAuth();
  const treks = useMyTreks(userId);
  const savedIds = useSaved(userId);
  const everything = useTreks();
  const saved = (everything.data ?? []).filter((t) => savedIds.data?.has(t.id));

  const upcoming = (treks.data ?? []).filter((t) => t.end_date >= today());
  const past = (treks.data ?? []).filter((t) => t.end_date < today()).reverse();

  return (
    <View style={{ flex: 1 }}>
      <TopBar />
      <Page>
        <T v="h1" accessibilityRole="header" style={{ marginBottom: space[8] }}>
          My treks
        </T>
        {!ready || treks.isLoading ? (
          <Loading />
        ) : !userId ? (
          <SignedOut title="Your treks live here" body="Sign in to see the groups you host, have joined or asked to join." />
        ) : upcoming.length + past.length + saved.length === 0 ? (
          <Empty
            title="Nothing planned yet"
            body="Find a group that is going where you want to go, or post your own."
            action={<Button label="Find a trek" onPress={() => router.navigate('/')} />}
          />
        ) : (
          <>
            {upcoming.length > 0 ? <TrekGrid treks={upcoming} /> : null}
            {saved.length > 0 ? (
              <>
                <T v="h1" style={{ marginBottom: space[5], marginTop: upcoming.length ? space[12] : 0 }}>
                  Saved
                </T>
                <TrekGrid treks={saved} />
              </>
            ) : null}
            {past.length > 0 ? (
              <>
                <T v="h2" tone="text2" style={{ marginBottom: space[5], marginTop: space[10] }}>
                  Past
                </T>
                <TrekGrid treks={past} />
              </>
            ) : null}
          </>
        )}
      </Page>
    </View>
  );
}
