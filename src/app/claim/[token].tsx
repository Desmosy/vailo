import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, Empty, Loading, T } from '@/components/ui';
import { newCreateDraft, useClaimDraft, useDraftForClaim } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

const GONE = {
  claimed: ['This trek was already claimed', 'Someone already posted it from this link. If that was you, find it under your treks.'],
  cancelled: ['This link no longer works', 'Ask the Synoh team to send you a new one.'],
  expired: ['This link has run out', 'Claim links last 14 days, or until the trek starts. Ask the Synoh team for a new one.'],
  missing: ['We could not find this link', 'Check you copied the whole link, or ask the Synoh team to send it again.'],
} as const;

/**
 * The organiser's Claim link. They check the trek the Synoh team filled in, change
 * anything they like, and post it as its Host. Synoh is not part of the trek after that.
 */
export default function Claim() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { userId, needsProfile, ready } = useAuth();
  const draft = useDraftForClaim(token);
  const [attempt] = useState(newCreateDraft);
  const claim = useClaimDraft(token, attempt);

  if (!ready || draft.isLoading) return <Loading />;
  const d = draft.data;

  if (!d || d.state !== 'ready') {
    const [title, body] = GONE[d?.state ?? 'missing'];
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Claim your trek" />
        <Page>
          <Empty title={title} body={draft.error?.message ?? body} action={<Button label="Go to explore" onPress={() => router.replace('/')} />} />
        </Page>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Claim your trek" />
      <Page maxWidth={1120} footer={false}>
        <View style={{ gap: space[5] }}>
          <Card style={{ padding: space[5], gap: space[2] }}>
            <T v="h2">Your trek is ready to post</T>
            <T tone="text2">
              The Synoh team filled this in from what you told us. Check it, change anything you like, and post it. You'll be its
              Host: you decide who joins, and it's yours to run. Synoh isn't part of the group.
            </T>
            {!userId ? <Button label="Sign in to claim it" onPress={() => router.push('/sign-in')} style={{ alignSelf: 'flex-start' }} /> : null}
          </Card>
          {userId && !needsProfile ? (
            <EventForm
              key={userId}
              userId={userId}
              prefill={d.fields}
              initialMeeting={d.meeting}
              submitLabel="Post trek"
              pending={claim.isPending}
              serverError={claim.error?.message}
              onSubmit={(values, meeting) =>
                claim.mutate({ ...values, host_id: userId, meeting }, { onSuccess: (row) => router.replace(`/t/${row.id}`) })
              }
            />
          ) : null}
        </View>
      </Page>
    </View>
  );
}
