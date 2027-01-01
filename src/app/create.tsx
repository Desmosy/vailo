import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Chip, Field, Loading } from '@/components/ui';
import { newCreateDraft, useCompaniesICanHostFor, useCreateEvent, useMyGuide } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

export default function Create() {
  const { userId, needsProfile, ready } = useAuth();
  const { company } = useLocalSearchParams<{ company?: string }>();
  const [draft] = useState(newCreateDraft);
  const create = useCreateEvent(draft);
  const guide = useMyGuide(userId);
  // Companies that can post this trek with this person as Host: ones they run, or guide for.
  const companies = useCompaniesICanHostFor(userId, guide.data?.id ?? null);
  const [companyId, setCompanyId] = useState<string | null>(company ?? null);
  const postingFor = companies.find((c) => c.id === companyId) ?? null;

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in?next=create');
  }, [ready, userId]);

  if (!userId || needsProfile) return <Loading />;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title={postingFor ? `Host a trek for ${postingFor.name}` : 'Host a trek'} />
      <Page maxWidth={1120} footer={false}>
        <EventForm key={userId}
          userId={userId}
          submitLabel="Post trek"
          pending={create.isPending}
          serverError={create.error?.message}
          beforeSubmit={() =>
            companies.length ? (
              <Field label="Post as" hint="A company trek shows the company's name. You're still its Host, and you approve who joins.">
                <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
                  <Chip label="Just me" selected={!postingFor} onPress={() => setCompanyId(null)} />
                  {companies.map((c) => (
                    <Chip key={c.id} label={c.name} selected={postingFor?.id === c.id} onPress={() => setCompanyId(c.id)} />
                  ))}
                </View>
              </Field>
            ) : null
          }
          onSubmit={(values, meeting) =>
            create.mutate(
              { ...values, ...(postingFor ? { company_id: postingFor.id } : {}), host_id: userId, meeting },
              { onSuccess: (row) => router.replace(`/t/${row.id}`) },
            )
          }
        />
      </Page>
    </View>
  );
}
