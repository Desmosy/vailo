import { router } from 'expo-router';
import { View } from 'react-native';

import { SignedOut } from '@/components/SignedOut';
import { EventGrid } from '@/components/EventGrid';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Button, Empty, Loading, T } from '@/components/ui';
import { useMyEvents, useSaved, useEvents } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/format';
import { space } from '@/theme';

export default function MyEvents() {
  const { userId, ready } = useAuth();
  const events = useMyEvents(userId);
  const savedIds = useSaved(userId);
  const everything = useEvents();
  const saved = (everything.data ?? []).filter((t) => savedIds.data?.has(t.id));

  const upcoming = (events.data ?? []).filter((t) => t.end_date >= today());
  const past = (events.data ?? []).filter((t) => t.end_date < today()).reverse();

  return (
    <View style={{ flex: 1 }}>
      <TopBar tabTitle="My treks" />
      <Page section="trips" onRefresh={userId ? () => Promise.all([events.refetch(), savedIds.refetch(), everything.refetch()]) : undefined}>
        <T v="h1" accessibilityRole="header" style={{ marginBottom: space[8] }}>
          My treks
        </T>
        {!ready || events.isLoading ? (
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
            {upcoming.length > 0 ? <EventGrid events={upcoming} /> : null}
            {saved.length > 0 ? (
              <>
                <T v="h1" style={{ marginBottom: space[5], marginTop: upcoming.length ? space[12] : 0 }}>
                  Saved
                </T>
                <EventGrid events={saved} />
              </>
            ) : null}
            {past.length > 0 ? (
              <>
                <T v="h2" tone="text2" style={{ marginBottom: space[5], marginTop: space[10] }}>
                  Past
                </T>
                <EventGrid events={past} />
              </>
            ) : null}
          </>
        )}
      </Page>
    </View>
  );
}
