import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, Empty, ErrorNote, Input, Loading, T } from '@/components/ui';
import { usePendingLicences, useReviewLicence, type LicenceToCheck } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { space } from '@/theme';

/** Staff only: guide licences waiting for a check. The database refuses anyone else. */
export default function Staff() {
  const { ready, profile } = useAuth();
  const staff = !!profile?.is_staff;
  const licences = usePendingLicences(staff);

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Staff" />
      <Page maxWidth={760}>
        {!ready ? (
          <Loading />
        ) : !staff ? (
          <Empty
            title="Only staff can see this"
            body="This page is for the Vailo team."
            action={<Button label="Go to explore" onPress={() => router.replace('/')} />}
          />
        ) : (
          <View style={{ gap: space[6] }}>
            <View style={{ gap: space[2] }}>
              <T v="h1" accessibilityRole="header">
                Guide licences to check
              </T>
              <T tone="text2">
                Check each licence against the official register before you confirm it. Rejecting one removes the guide from every trek that
                has not finished. Every decision is logged.
              </T>
            </View>
            {licences.isLoading ? <Loading /> : null}
            <ErrorNote message={licences.error?.message} />
            {licences.data?.length === 0 ? <T tone="text2">Nothing waiting. All licences are checked.</T> : null}
            {(licences.data ?? []).map((g) => (
              <LicenceRow key={g.id} guide={g} />
            ))}
          </View>
        )}
      </Page>
    </View>
  );
}

function LicenceRow({ guide }: { guide: LicenceToCheck }) {
  const review = useReviewLicence();
  const [note, setNote] = useState('');

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ gap: 2 }}>
        <T v="h3">{guide.name}</T>
        <T v="strong">Licence {guide.licence_number}</T>
        <T v="small" tone="text2">
          {[
            guide.contact?.phone ? `Phone ${guide.contact.phone}` : 'No phone given',
            guide.account ? `Has an account (${guide.account.name})` : 'No account',
            guide.added_by && guide.added_by.id !== guide.account?.id ? `Added by host ${guide.added_by.name}` : null,
            `Sent ${timeAgo(guide.created_at)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </T>
      </View>
      <Input
        accessibilityLabel="Note for the log"
        placeholder="Note for the log, for example where you checked it"
        value={note}
        onChangeText={setNote}
        maxLength={1000}
      />
      <ErrorNote message={review.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label="Licence is valid"
          size="sm"
          disabled={review.isPending}
          onPress={() => review.mutate({ guideId: guide.id, approve: true, note: note.trim() })}
        />
        <Button
          label="Reject"
          size="sm"
          variant="danger"
          disabled={review.isPending}
          onPress={() => review.mutate({ guideId: guide.id, approve: false, note: note.trim() })}
        />
      </View>
    </Card>
  );
}
