import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, ErrorNote, Loading, T } from '@/components/ui';
import { useAcceptManagerInvite, useManagerInvite } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

const DEAD = {
  used: 'This invite was already used.',
  cancelled: 'This invite was cancelled. Ask the company for a new one.',
  expired: 'This invite ran out. Ask the company for a new one.',
  missing: "This invite doesn't exist. Check the link in the email.",
} as const;

/** An invite to manage a company, opened from the email. Only the account with the invited email can accept. */
export default function JoinCompany() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { ready, userId } = useAuth();
  const invite = useManagerInvite(token);
  const accept = useAcceptManagerInvite();
  if (!ready || invite.isLoading) return <Loading />;
  const i = invite.data;
  const state = i?.state ?? 'missing';

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Manage a company" />
      <Page maxWidth={620}>
        <Card style={{ padding: space[5], gap: space[3] }}>
          {state !== 'ready' ? (
            <>
              <T v="h2">This invite doesn't work</T>
              <T tone="text2">{DEAD[state]}</T>
              <Button label="Go to explore" variant="secondary" onPress={() => router.replace('/')} style={{ alignSelf: 'flex-start' }} />
            </>
          ) : (
            <>
              <T v="h2">Help run {i!.company_name} on Synoh</T>
              <T tone="text2">Managers post the company's treks, add its guides, and offer guides and porters to treks.</T>
              <T tone="text2">This invite is for {i!.email_hint}. Sign in with that email to accept.</T>
              {userId ? (
                <Button
                  label="Accept and become a manager"
                  loading={accept.isPending}
                  onPress={() => accept.mutate(token, { onSuccess: (slug: string) => router.replace(`/c/${slug}`) })}
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : (
                <Button label="Sign in first" onPress={() => router.push('/sign-in')} style={{ alignSelf: 'flex-start' }} />
              )}
              <ErrorNote message={accept.error?.message} />
            </>
          )}
        </Card>
      </Page>
    </View>
  );
}
