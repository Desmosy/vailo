import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { VerifyNote } from '@/components/AboutYou';
import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Loading } from '@/components/ui';
import { useCreateEvent } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function Create() {
  const { userId, needsProfile, ready, verified } = useAuth();
  const create = useCreateEvent();

  useEffect(() => {
    if (ready && (!userId || needsProfile)) router.replace('/sign-in');
  }, [ready, userId, needsProfile]);

  if (!userId) return <Loading />;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Host a trek" />
      <Page maxWidth={1120} footer={false}>
        <EventForm
          userId={userId}
          submitLabel="Post trek"
          pending={create.isPending}
          disabled={!verified}
          serverError={create.error?.message}
          beforeSubmit={() => (verified ? null : <VerifyNote what="host a trek" />)}
          onSubmit={(values) => create.mutate({ ...values, host_id: userId }, { onSuccess: (row) => router.replace(`/t/${row.id}`) })}
        />
      </Page>
    </View>
  );
}
