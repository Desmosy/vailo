import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Empty, ErrorNote, Field, Input, Loading } from '@/components/ui';
import { useSaveDraft, useStaffDraft } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/**
 * Staff fill in a trek for an organiser and save it as a draft. Nothing is posted:
 * the organiser posts it as its Host when they open the Claim link.
 */
export default function StaffDraft() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { ready, userId, profile } = useAuth();
  const existing = useStaffDraft(id ?? null);
  const save = useSaveDraft();
  const [forWhom, setForWhom] = useState<string | null>(null);
  const [whoError, setWhoError] = useState<string | null>(null);

  if (!ready || (id && existing.isLoading)) return <Loading />;
  if (!userId || !profile?.is_staff) {
    return <Empty title="Only staff can see this" body="This page is for the Synoh team." />;
  }
  const draft = existing.data ?? null;
  const who = forWhom ?? draft?.for_whom ?? '';

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title={draft ? 'Change draft' : 'Draft a trek'} />
      <Page maxWidth={1120} footer={false}>
        <EventForm
          key={draft?.id ?? 'new'}
          userId={userId}
          prefill={draft?.fields}
          initialMeeting={draft?.meeting}
          submitLabel="Save draft"
          pending={save.isPending}
          serverError={save.error?.message}
          beforeSubmit={() => (
            <Field label="Who is this for" hint="Only Staff see this. Say who the organiser is and where you found them.">
              <Input
                accessibilityLabel="Who is this for"
                placeholder="Ram, from the Mardi Himal Facebook group"
                value={who}
                onChangeText={setForWhom}
                maxLength={200}
              />
              <ErrorNote message={whoError} />
            </Field>
          )}
          onSubmit={(fields, meeting) => {
            if (who.trim().length < 2) return setWhoError('Say who this trek is for.');
            setWhoError(null);
            save.mutate({ id: draft?.id ?? null, forWhom: who.trim(), fields, meeting }, { onSuccess: () => router.replace('/staff?tab=handover') });
          }}
        />
      </Page>
    </View>
  );
}
