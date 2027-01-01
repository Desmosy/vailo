import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, Button, Card, Chip, ErrorNote, Input, SectionTitle, T } from '@/components/ui';
import {
  useAttendanceMarker,
  useCompaniesICanHostFor,
  useEventCompanies,
  useMarkAttendance,
  useMyGuide,
  useMyCompanyReviews,
  useMyReviews,
  useWriteCompanyReview,
  useWriteReview,
  type EventCompany,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { COMPANY_REVIEW_TAGS, REVIEW_TAGS } from '@/lib/catalog';
import { eventState } from '@/lib/event';
import { addDays, shortDate, today } from '@/lib/format';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/**
 * What happens once a trek has started: the host (or later the guide) marks
 * who made it, and once it has ended everyone reviews the people they went with.
 */
export function AfterTrek({ event }: { event: Event }) {
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const inGroup = s.isHost || s.isGoing || s.isGuide;
  if (!userId || !inGroup || s.isCancelled || !s.hasStarted) return null;
  return (
    <>
      <Attendance event={event} />
      {s.isPast ? <Reviews event={event} /> : null}
      {s.isPast ? <CompanyReviews event={event} /> : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// attendance
// ---------------------------------------------------------------------------

function Attendance({ event }: { event: Event }) {
  const { userId } = useAuth();
  const marker = useAttendanceMarker(event.id, true);
  const mark = useMarkAttendance(event.id);
  const s = eventState(event, userId);
  if (!marker.data) return null;

  const byHost = marker.data === 'host';
  const people = s.going.filter((m) => m.user_id !== userId && (byHost || m.attendance == null));
  const guide = byHost && s.guide && !s.hostIsGuide ? event.guide_assignment : null;
  const deadline = shortDate(addDays(event.end_date, byHost ? 7 : 30));

  return (
    <View>
      <SectionTitle sub={`Mark each person by ${deadline}. A no-show is a strike; if nobody is marked, nobody gets one.`}>
        Who made it
      </SectionTitle>
      <Card style={{ padding: space[4], gap: space[4] }}>
        {people.map((m) => (
          <AttendanceRow
            key={m.user_id}
            name={m.profile.name}
            avatar={<Avatar person={m.profile} size={36} />}
            value={m.attendance}
            disabled={mark.isPending}
            onChange={(attendance) => mark.mutate({ userId: m.user_id, attendance })}
          />
        ))}
        {guide ? (
          <AttendanceRow
            name={`${guide.guide.name} (guide)`}
            value={guide.attendance}
            disabled={mark.isPending}
            onChange={(attendance) => mark.mutate({ userId: null, attendance })}
          />
        ) : null}
        {people.length === 0 && !guide ? (
          <T v="small" tone="text2">
            Everyone is marked.
          </T>
        ) : null}
        <ErrorNote message={mark.error?.message} />
      </Card>
    </View>
  );
}

function AttendanceRow({
  name,
  avatar,
  value,
  disabled,
  onChange,
}: {
  name: string;
  avatar?: ReactNode;
  value: 'completed' | 'no_show' | null;
  disabled: boolean;
  onChange: (v: 'completed' | 'no_show') => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], flexWrap: 'wrap' }}>
      {avatar}
      <T v="strong" style={{ flex: 1, minWidth: 120 }}>
        {name}
      </T>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Chip label="Made it" selected={value === 'completed'} onPress={() => !disabled && onChange('completed')} />
        <Chip label="No-show" selected={value === 'no_show'} onPress={() => !disabled && onChange('no_show')} />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// reviews
// ---------------------------------------------------------------------------

type Subject = { key: string; name: string; userId: string | null; guideId: string | null; person?: Parameters<typeof Avatar>[0]['person'] };

function Reviews({ event }: { event: Event }) {
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const mine = useMyReviews(event.id, userId);
  const [open, setOpen] = useState<string | null>(null);

  const me = s.going.find((m) => m.user_id === userId);
  const iWent = s.isGuide ? event.guide_assignment?.attendance !== 'no_show' : me?.attendance !== 'no_show';
  const closes = addDays(event.end_date, 30);
  if (!iWent || today() > closes) return null;

  const subjects: Subject[] = s.going
    .filter((m) => m.user_id !== userId && m.attendance !== 'no_show')
    .map((m) => ({ key: m.user_id, name: m.profile.name, userId: m.user_id, guideId: null, person: m.profile }));
  const g = event.guide_assignment;
  if (g && g.attendance !== 'no_show' && g.guide.profile_id !== userId && !s.hostIsGuide) {
    subjects.push({ key: `guide:${g.guide_id}`, name: `${g.guide.name} (guide)`, userId: null, guideId: g.guide_id });
  }
  const done = (sub: Subject) =>
    (mine.data ?? []).find((r) => (sub.userId ? r.subject_user === sub.userId : r.subject_guide === sub.guideId));

  if (subjects.length === 0) return null;
  return (
    <View>
      <SectionTitle sub={`Would you trek with them again? Each review stays hidden until they review you back, or for 14 days. Open until ${shortDate(closes)}.`}>
        Review your group
      </SectionTitle>
      <View style={{ gap: space[3] }}>
        {subjects.map((sub) => {
          const review = done(sub);
          return (
            <Card key={sub.key} style={{ padding: space[4], gap: space[3] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                {sub.person ? <Avatar person={sub.person} size={36} /> : null}
                <T v="strong" style={{ flex: 1 }}>
                  {sub.name}
                </T>
                {review ? (
                  <Badge label={review.would_again ? 'Would trek again' : 'Would not trek again'} tone={review.would_again ? 'green' : 'neutral'} />
                ) : open === sub.key ? null : (
                  <Button label="Review" size="sm" variant="secondary" onPress={() => setOpen(sub.key)} />
                )}
              </View>
              {!review && open === sub.key ? <ReviewForm event={event} subject={sub} onDone={() => setOpen(null)} /> : null}
            </Card>
          );
        })}
      </View>
    </View>
  );
}

function ReviewForm({ event, subject, onDone }: { event: Event; subject: Subject; onDone: () => void }) {
  const t = useTheme();
  const write = useWriteReview(event.id);
  const [again, setAgain] = useState<'yes' | 'no' | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const first = subject.name.split(' ')[0];

  function toggle(tag: string) {
    setTags((cur) => (cur.includes(tag) ? cur.filter((x) => x !== tag) : cur.length >= 3 ? cur : [...cur, tag]));
  }

  return (
    <View style={{ gap: space[3] }}>
      <T v="label">Would you trek with {first} again?</T>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Chip label="Yes" selected={again === 'yes'} onPress={() => setAgain('yes')} />
        <Chip label="No" selected={again === 'no'} onPress={() => setAgain('no')} />
      </View>
      <T v="label">Up to 3 that fit ({tags.length}/3)</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {[...REVIEW_TAGS.good, ...REVIEW_TAGS.bad].map((tag) => (
          <Chip key={tag} label={tag} selected={tags.includes(tag)} onPress={() => toggle(tag)} />
        ))}
      </View>
      <Input
        multiline
        accessibilityLabel="A few words, optional"
        placeholder="A few words, optional"
        value={body}
        onChangeText={setBody}
        maxLength={1000}
        style={{ minHeight: 72, backgroundColor: t.bg }}
      />
      <View style={{ backgroundColor: t.pill, borderRadius: radius.md, padding: space[3] }}>
        <T v="small" tone="text2">
          {first} sees this once they review you, or 14 days after the trek. You can&apos;t change it after sending.
        </T>
      </View>
      <ErrorNote message={write.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label="Send review"
          size="sm"
          disabled={!again}
          loading={write.isPending}
          onPress={() =>
            write.mutate(
              { subjectUser: subject.userId, subjectGuide: subject.guideId, wouldAgain: again === 'yes', tags, body: body.trim() },
              { onSuccess: onDone },
            )
          }
        />
        <Button label="Not now" size="sm" variant="ghost" onPress={onDone} />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// reviewing the companies that worked on the trek
// ---------------------------------------------------------------------------

const ROLE = { posted: 'ran the trek', guide: 'sent the guide', porters: 'sent the porters' } as const;

function CompanyReviews({ event }: { event: Event }) {
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const closes = addDays(event.end_date, 30);
  const me = s.going.find((m) => m.user_id === userId);
  const iWent = s.isGuide ? event.guide_assignment?.attendance !== 'no_show' : me?.attendance !== 'no_show';
  const open = iWent && today() <= closes;
  const companies = useEventCompanies(event.id, open);
  const mine = useMyCompanyReviews(event.id, userId);
  // The database refuses a review of a company you run or guide for, so don't offer one.
  const myGuide = useMyGuide(userId);
  const own = new Set(useCompaniesICanHostFor(userId, myGuide.data?.id ?? null).map((c) => c.id));
  const reviewable = (companies.data ?? []).filter((c) => !own.has(c.company_id));
  const [writing, setWriting] = useState<string | null>(null);
  if (!open || !reviewable.length) return null;

  return (
    <View>
      <SectionTitle sub={`Would you use them again? Your review shows on the company's page with your first name. Open until ${shortDate(closes)}.`}>
        Review the company
      </SectionTitle>
      <View style={{ gap: space[3] }}>
        {reviewable.map((c) => {
          const done = (mine.data ?? []).find((r) => r.company_id === c.company_id);
          return (
            <Card key={c.company_id} style={{ padding: space[4], gap: space[3] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                <View style={{ flex: 1 }}>
                  <T v="strong">{c.company_name}</T>
                  <T v="small" tone="text2">{c.roles.map((r) => ROLE[r]).join(', ').replace(/^./, (x) => x.toUpperCase())}</T>
                </View>
                {done ? (
                  <Badge label={done.would_again ? 'Would use again' : 'Would not use again'} tone={done.would_again ? 'green' : 'neutral'} />
                ) : writing === c.company_id ? null : (
                  <Button label="Review" size="sm" variant="secondary" onPress={() => setWriting(c.company_id)} />
                )}
              </View>
              {!done && writing === c.company_id ? <CompanyReviewForm event={event} company={c} onDone={() => setWriting(null)} /> : null}
            </Card>
          );
        })}
      </View>
    </View>
  );
}

function CompanyReviewForm({ event, company, onDone }: { event: Event; company: EventCompany; onDone: () => void }) {
  const t = useTheme();
  const write = useWriteCompanyReview(event.id);
  const [again, setAgain] = useState<'yes' | 'no' | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [body, setBody] = useState('');

  function toggle(tag: string) {
    setTags((cur) => (cur.includes(tag) ? cur.filter((x) => x !== tag) : cur.length >= 3 ? cur : [...cur, tag]));
  }

  return (
    <View style={{ gap: space[3] }}>
      <T v="label">Would you use {company.company_name} again?</T>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Chip label="Yes" selected={again === 'yes'} onPress={() => setAgain('yes')} />
        <Chip label="No" selected={again === 'no'} onPress={() => setAgain('no')} />
      </View>
      <T v="label">Up to 3 that fit ({tags.length}/3)</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {[...COMPANY_REVIEW_TAGS.good, ...COMPANY_REVIEW_TAGS.bad].map((tag) => (
          <Chip key={tag} label={tag} selected={tags.includes(tag)} onPress={() => toggle(tag)} />
        ))}
      </View>
      <Input
        multiline
        accessibilityLabel="A few words, optional"
        placeholder="How were the guide, porters and planning? Optional"
        value={body}
        onChangeText={setBody}
        maxLength={1000}
        style={{ minHeight: 72, backgroundColor: t.bg }}
      />
      <View style={{ backgroundColor: t.pill, borderRadius: radius.md, padding: space[3] }}>
        <T v="small" tone="text2">It shows on the company&apos;s page straight away, with your first name. You can&apos;t change it after sending.</T>
      </View>
      <ErrorNote message={write.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label="Send review"
          size="sm"
          disabled={!again}
          loading={write.isPending}
          onPress={() => write.mutate({ companyId: company.company_id, wouldAgain: again === 'yes', tags, body: body.trim() }, { onSuccess: onDone })}
        />
        <Button label="Not now" size="sm" variant="ghost" onPress={onDone} />
      </View>
    </View>
  );
}
