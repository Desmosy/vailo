import { Image } from 'expo-image';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { artSource } from '@/components/Cover';
import { Page } from '@/components/Page';
import { Overview, People, Treks } from '@/components/StaffDashboard';
import { StaffCompanies, StaffPorters } from '@/components/StaffCompanies';
import { Handover } from '@/components/StaffHandover';
import { Appeals, FeedbackNotes, IdCards, MedicalRelease, OtherReports, Penalties, QueueTitle, ShareTotals, StaffLog, Tabs } from '@/components/StaffQueues';
import { TopBar } from '@/components/TopBar';
import { Button, Card, Empty, ErrorNote, Input, Loading, T } from '@/components/ui';
import {
  useContentReports,
  useDismissReport,
  useIdQueue,
  useOpenAppeals,
  useOtherReports,
  usePendingLicences,
  useRemoveContent,
  useReviewLicence,
  type ContentReport,
  type LicenceToCheck,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { space } from '@/theme';

type Queue = 'overview' | 'people' | 'treks' | 'handover' | 'companies' | 'porters' | 'reports' | 'content' | 'licences' | 'penalties' | 'appeals' | 'medical' | 'ids' | 'sharing' | 'notes' | 'log';

/** Staff only: how the app is doing, and every queue the team works from. The database refuses anyone else, and logs every action. */
export default function Staff() {
  const { ready, profile } = useAuth();
  const staff = !!profile?.is_staff;
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [queue, setQueue] = useState<Queue>(tab === 'handover' ? 'handover' : 'overview');
  // Test accounts and Staff are left out everywhere unless this is on; it carries across tabs.
  const [includeTest, setIncludeTest] = useState(false);
  const qc = useQueryClient();
  const licences = usePendingLicences(staff);
  const content = useContentReports(staff);
  const others = useOtherReports(staff);
  const appeals = useOpenAppeals(staff);
  const ids = useIdQueue(staff);
  const tabs: { key: Queue; label: string; badge?: number }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'people', label: 'People' },
    { key: 'treks', label: 'Treks' },
    { key: 'handover', label: 'Handover' },
    { key: 'companies', label: 'Companies' },
    { key: 'porters', label: 'Porters' },
    { key: 'reports', label: 'Treks, people, messages', badge: others.data?.length },
    { key: 'content', label: 'Posts and comments', badge: content.data?.length },
    { key: 'licences', label: 'Guide licences', badge: licences.data?.length },
    { key: 'ids', label: 'Citizenship cards', badge: ids.data?.length },
    { key: 'appeals', label: 'Appeals', badge: appeals.data?.length },
    { key: 'penalties', label: 'Strikes and bans' },
    { key: 'medical', label: 'Medical info' },
    { key: 'sharing', label: 'Sharing' },
    { key: 'notes', label: 'Notes from people' },
    { key: 'log', label: 'Log' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Staff" />
      <Page
        maxWidth={queue === 'overview' || queue === 'people' || queue === 'treks' ? 1100 : 760}
        footer={false}
        onRefresh={staff ? () => qc.invalidateQueries({ queryKey: ['staff'] }) : undefined}>
        {!ready ? (
          <Loading />
        ) : !staff ? (
          <Empty
            title="Only staff can see this"
            body="This page is for the Synoh team."
            action={<Button label="Go to explore" onPress={() => router.replace('/')} />}
          />
        ) : (
          <View style={{ gap: space[6] }}>
            <Tabs tabs={tabs} value={queue} onChange={setQueue} />
            {queue === 'overview' ? <Overview includeTest={includeTest} onIncludeTest={setIncludeTest} /> : null}
            {queue === 'people' ? <People includeTest={includeTest} onIncludeTest={setIncludeTest} /> : null}
            {queue === 'treks' ? <Treks includeTest={includeTest} onIncludeTest={setIncludeTest} /> : null}
            {queue === 'handover' ? <Handover /> : null}
            {queue === 'companies' ? <StaffCompanies /> : null}
            {queue === 'porters' ? <StaffPorters /> : null}
            {queue === 'reports' ? <OtherReports /> : null}
            {queue === 'content' ? <ContentQueue reports={content} /> : null}
            {queue === 'licences' ? <LicenceQueue licences={licences} /> : null}
            {queue === 'ids' ? <IdCards /> : null}
            {queue === 'appeals' ? <Appeals /> : null}
            {queue === 'penalties' ? <Penalties /> : null}
            {queue === 'medical' ? <MedicalRelease /> : null}
            {queue === 'sharing' ? <ShareTotals /> : null}
            {queue === 'notes' ? <FeedbackNotes /> : null}
            {queue === 'log' ? <StaffLog /> : null}
          </View>
        )}
      </Page>
    </View>
  );
}

function ContentQueue({ reports }: { reports: ReturnType<typeof useContentReports> }) {
  return (
    <>
      <QueueTitle
        title="Reported posts and comments"
        sub="Removing hides it from everyone except its author, who is told the team removed it. Dismissing keeps it up. Both are logged."
      />
      {reports.isLoading ? <Loading /> : null}
      <ErrorNote message={reports.error?.message} />
      {reports.data?.length === 0 ? <T tone="text2">No open reports.</T> : null}
      {(reports.data ?? []).map((r) => (
        <ReportRow key={r.report_id} report={r} />
      ))}
    </>
  );
}

function LicenceQueue({ licences }: { licences: ReturnType<typeof usePendingLicences> }) {
  return (
    <>
      <QueueTitle
        title="Guide licences to check"
        sub="Check each licence against the official register before you confirm it. Rejecting one removes the guide from every trek that has not finished. Every decision is logged."
      />
      {licences.isLoading ? <Loading /> : null}
      <ErrorNote message={licences.error?.message} />
      {licences.data?.length === 0 ? <T tone="text2">Nothing waiting. All licences are checked.</T> : null}
      {(licences.data ?? []).map((g) => (
        <LicenceRow key={g.id} guide={g} />
      ))}
    </>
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

function ReportRow({ report: r }: { report: ContentReport }) {
  const remove = useRemoveContent();
  const dismiss = useDismissReport();
  const [note, setNote] = useState('');
  const busy = remove.isPending || dismiss.isPending;
  const what = r.target_type === 'post' ? 'Post' : 'Comment';

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ gap: 2 }}>
        <T v="h3">
          {what} by {r.author_name}
        </T>
        <T v="small" tone="text2">
          Reported by {r.reporter_name} {timeAgo(r.reported_at)} · {what.toLowerCase()} posted {timeAgo(r.content_created_at)}
          {r.removed_at ? ' · already removed' : ''}
        </T>
      </View>
      <T>
        <T v="strong">Reason: </T>
        {r.reason}
      </T>
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        {r.image ? <Image source={artSource(r.image)} style={{ width: 96, height: 96, borderRadius: 8 }} contentFit="cover" /> : null}
        <T tone="text2" style={{ flex: 1 }}>
          {r.body ? `"${r.body}"` : 'No caption.'}
        </T>
      </View>
      <Link href={`/u/${r.author_id}`}>
        <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
          See {r.author_name}&apos;s profile
        </T>
      </Link>
      <Input
        accessibilityLabel="Note for the log"
        placeholder="Note for the log. Needed to remove."
        value={note}
        onChangeText={setNote}
        maxLength={1000}
      />
      <ErrorNote message={remove.error?.message ?? dismiss.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label={`Remove ${what.toLowerCase()}`}
          size="sm"
          variant="danger"
          disabled={busy || note.trim().length < 3 || !!r.removed_at}
          onPress={() => remove.mutate({ type: r.target_type, id: r.target_id, reason: note.trim() })}
        />
        <Button
          label="Dismiss report"
          size="sm"
          variant="secondary"
          disabled={busy}
          onPress={() => dismiss.mutate({ reportId: r.report_id, note: note.trim() })}
        />
      </View>
    </Card>
  );
}
