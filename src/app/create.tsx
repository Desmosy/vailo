import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Loading } from '@/components/ui';
import { useCreateEvent } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function Create() {
  const { userId, needsProfile, ready } = useAuth();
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
          serverError={create.error?.message}
          onSubmit={(values, meeting) =>
            create.mutate({ ...values, host_id: userId, meeting }, { onSuccess: (row) => router.replace(`/t/${row.id}`) })
          }
        />
      </Page>
    </View>
  );
}
