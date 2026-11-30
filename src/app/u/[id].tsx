import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { ProfileHeader } from '@/components/ProfileHeader';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Button, Empty, Loading } from '@/components/ui';
import { useProfile } from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { space } from '@/theme';

import { Hosted } from '../(tabs)/profile';

export default function UserPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const person = useProfile(id);

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title={person.data?.name ?? 'Profile'} />
      <Page maxWidth={760}>
        {person.isLoading ? (
          <Loading />
        ) : !person.data ? (
          <Empty title="Person not found" body="This profile does not exist any more." />
        ) : (
          <View style={{ gap: space[8] }}>
            <ProfileHeader
              person={person.data}
              actions={
                userId === id ? (
                  <Button label="This is you" size="sm" variant="secondary" onPress={() => router.navigate('/profile')} />
                ) : (
                  <Button label="Message" size="sm" onPress={() => requireAuth(() => router.push(`/chat/dm/${id}`))} />
                )
              }
            />
            <Hosted userId={id} />
          </View>
        )}
      </Page>
    </View>
  );
}
