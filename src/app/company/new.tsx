import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { CompanyForm } from '@/components/CompanyForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Loading, T } from '@/components/ui';
import { useCreateCompany } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

export default function NewCompany() {
  const { ready, userId, needsProfile } = useAuth();
  const create = useCreateCompany();

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in');
  }, [ready, userId]);
  if (!userId || needsProfile) return <Loading />;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Add your company" />
      <Page maxWidth={720}>
        <View style={{ gap: space[5] }}>
          <View style={{ gap: space[2] }}>
            <T v="h1" accessibilityRole="header">Add your trekking company</T>
            <T tone="text2">
              Post your treks, keep track of who's coming, and offer your guides and porters to treks on Synoh. You can add other
              managers once it's made. Nothing is paid through Synoh.
            </T>
          </View>
          <CompanyForm
            submitLabel="Make the company page"
            pending={create.isPending}
            serverError={create.error?.message}
            onSubmit={(v) => create.mutate(v, { onSuccess: (row) => router.replace(`/company/${row.id}`) })}
          />
        </View>
      </Page>
    </View>
  );
}
