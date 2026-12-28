import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, ErrorNote, Loading, T } from '@/components/ui';
import { useJoinCompany } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

/** A company's manager link: the person who opens it becomes one of its managers. */
export default function JoinCompany() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { ready, userId } = useAuth();
  const join = useJoinCompany();
  if (!ready) return <Loading />;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Manage a company" />
      <Page maxWidth={620}>
        <Card style={{ padding: space[5], gap: space[3] }}>
          <T v="h2">You were asked to help run a company on Synoh</T>
          <T tone="text2">Managers post the company's treks, add its guides, and offer guides and porters to treks.</T>
          {userId ? (
            <Button
              label="Become a manager"
              loading={join.isPending}
              onPress={() => join.mutate(token, { onSuccess: (slug) => router.replace(`/c/${slug}`) })}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : (
            <Button label="Sign in first" onPress={() => router.push('/sign-in')} style={{ alignSelf: 'flex-start' }} />
          )}
          <ErrorNote message={join.error?.message} />
        </Card>
      </Page>
    </View>
  );
}
