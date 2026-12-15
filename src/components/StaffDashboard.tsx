import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { QueueTitle } from '@/components/StaffQueues';
import { Avatar, Badge, Button, Card, Chip, ErrorNote, Input, Loading, T } from '@/components/ui';
import {
  logPeopleSearch,
  STAFF_PAGE,
  useMarkTest,
  useStaffOverview,
  useStaffPeople,
  useStaffTreks,
  type PeopleFilters,
  type StaffOverview,
  type StaffPerson,
  type StaffTrek,
  type TrekPhase,
} from '@/lib/api';
import { region } from '@/lib/catalog';
import { compactRange, shortDate, timeAgo } from '@/lib/format';
import type { Region } from '@/lib/types';
import { radius, space, useTheme, useWide } from '@/theme';

// ---------------------------------------------------------------------------
// shared bits
// ---------------------------------------------------------------------------

const n = (v: number | null | undefined) => Number(v ?? 0).toLocaleString('en-US');
/** "5m ago", "3d ago", or "on Dec 4" once it is a week old. */
const when = (iso: string) => {
  const t = timeAgo(iso);
  return t === 'now' ? 'just now' : /^\d+[mhd]$/.test(t) ? `${t} ago` : `on ${t}`;
};
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–');

/** The switch that brings Test accounts and Staff back into every count and list. */
export function IncludeTest({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ alignSelf: 'flex-start' }}>
      <Chip label="Show test and staff accounts" selected={value} onPress={() => onChange(!value)} />
    </View>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space[3] }}>
      <T v="eyebrow" tone="text2" accessibilityRole="header">
        {title}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>{children}</View>
    </View>
  );
}

/** One headline number, with how many of it came in the last 7 days. */
function Stat({ label, value, week, note }: { label: string; value: string; week?: number; note?: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 150,
        padding: space[4],
        gap: 2,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: t.border,
        backgroundColor: t.card,
      }}>
      <T v="small" tone="text2">
        {label}
      </T>
      <T v="h2">{value}</T>
      {week !== undefined ? (
        <T v="micro" tone={week > 0 ? 'green' : 'text3'}>
          {week > 0 ? `+${n(week)} in 7 days` : 'None in 7 days'}
        </T>
      ) : null}
      {note ? (
        <T v="micro" tone="text3">
          {note}
        </T>
      ) : null}
    </View>
  );
}

function Pager({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / STAFF_PAGE));
  if (pages <= 1) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
      <Button label="Newer" size="sm" variant="secondary" disabled={page === 0} onPress={() => onChange(page - 1)} />
      <T v="small" tone="text2">
        Page {page + 1} of {pages}
      </T>
      <Button label="Older" size="sm" variant="secondary" disabled={page >= pages - 1} onPress={() => onChange(page + 1)} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// daily bars
// ---------------------------------------------------------------------------

const CHART_H = 120;
const GAP = 2;

/** One series per chart, so one colour and no legend. Hover or tap a day for its number. */
function DailyBars({ title, days, pick }: { title: string; days: StaffOverview['daily']; pick: (d: StaffOverview['daily'][number]) => number }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const values = days.map(pick);
  const max = Math.max(1, ...values);
  const peak = values.indexOf(Math.max(...values));
  const last = values.length - 1;
  const slot = values.length ? width / values.length : 0;
  const barW = Math.max(1, Math.min(28, slot - GAP));
  const shown = active ?? last;

  // Bars anchored to the baseline, with only their top corners rounded.
  const bar = (i: number, v: number) => {
    const h = v === 0 ? 0 : Math.max(3, (v / max) * (CHART_H - 18));
    const x = i * slot + (slot - barW) / 2;
    const y = CHART_H - h;
    const r = Math.min(4, barW / 2, h);
    return `M${x},${CHART_H} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${CHART_H} Z`;
  };

  return (
    <View style={{ gap: space[2], flexGrow: 1, flexBasis: 260 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T v="label">{title}</T>
        {values.length ? (
          <T v="small" tone="text2">
            {shortDate(days[shown].day)}: <T v="small">{n(values[shown])}</T>
          </T>
        ) : null}
      </View>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: CHART_H }}
        accessibilityLabel={`${title} per day: ${days.map((d, i) => `${shortDate(d.day)} ${values[i]}`).join(', ')}`}>
        {width > 0 ? (
          <Svg width={width} height={CHART_H}>
            <Line x1={0} x2={width} y1={CHART_H - 0.5} y2={CHART_H - 0.5} stroke={t.border} strokeWidth={1} />
            {values.map((v, i) =>
              v > 0 ? <Path key={days[i].day} d={bar(i, v)} fill={i === active ? t.accent : t.text} opacity={active === null || i === active ? 1 : 0.55} /> : null,
            )}
          </Svg>
        ) : null}
        {/* Hit areas: the whole column, taller and wider than the bar. */}
        <View style={{ position: 'absolute', inset: 0, flexDirection: 'row' }}>
          {days.map((d, i) => (
            <Pressable
              key={d.day}
              style={{ flex: 1 }}
              onHoverIn={() => setActive(i)}
              onHoverOut={() => setActive(null)}
              onPress={() => setActive(active === i ? null : i)}
              accessibilityLabel={`${shortDate(d.day)}: ${values[i]}`}
            />
          ))}
        </View>
        {/* Selective labels: the busiest day and today, never every bar. */}
        {width > 0 && values[peak] > 0 && peak !== last ? (
          <T v="micro" tone="text2" style={{ position: 'absolute', left: Math.max(0, peak * slot + slot / 2 - 12), top: CHART_H - (values[peak] / max) * (CHART_H - 18) - 16 }}>
            {n(values[peak])}
          </T>
        ) : null}
      </View>
      {values.length ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T v="micro" tone="text3">
            {shortDate(days[0].day)}
          </T>
          <T v="micro" tone="text3">
            Today
          </T>
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// funnel
// ---------------------------------------------------------------------------

const STEPS: { key: keyof StaffOverview['funnel']['all']; label: string }[] = [
  { key: 'signed_up', label: 'Signed up' },
  { key: 'profiled', label: 'Filled in their profile' },
  { key: 'acted', label: 'Asked to join or posted a trek' },
  { key: 'member', label: 'In a group with someone' },
  { key: 'finished', label: 'Finished a trek' },
];

function Funnel({ title, f }: { title: string; f: StaffOverview['funnel']['all'] }) {
  const t = useTheme();
  const top = f.signed_up;
  return (
    <View style={{ gap: space[3], flexGrow: 1, flexBasis: 280 }}>
      <T v="label">{title}</T>
      {STEPS.map((s) => {
        const v = f[s.key];
        return (
          <View key={s.key} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T v="small">{s.label}</T>
              <T v="small" tone="text2">
                {n(v)} · {pct(v, top)}
              </T>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: t.soft, overflow: 'hidden' }}>
              <View style={{ width: `${top ? (v / top) * 100 : 0}%`, height: 8, borderRadius: 4, backgroundColor: t.text }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// overview
// ---------------------------------------------------------------------------

export function Overview({ includeTest, onIncludeTest }: { includeTest: boolean; onIncludeTest: (v: boolean) => void }) {
  const o = useStaffOverview(includeTest, true);
  const d = o.data;

  return (
    <>
      <QueueTitle
        title="Overview"
        sub={`How Synoh is doing. Days are Nepal days.${includeTest ? '' : ' Test accounts and staff are left out.'}`}
      />
      <IncludeTest value={includeTest} onChange={onIncludeTest} />
      {o.isLoading ? <Loading /> : null}
      <ErrorNote message={o.error?.message} />
      {d ? (
        <View style={{ gap: space[8] }}>
          <Group title="People">
            <Stat label="Accounts" value={n(d.growth.people)} week={d.growth.people_week} note={`${n(d.growth.signups_today)} today`} />
            <Stat label="Active, 7 days" value={n(d.growth.active_7)} note={`${n(d.growth.active_30)} in 30 days`} />
            <Stat
              label="Locals · Visitors"
              value={`${n(d.growth.locals)} · ${n(d.growth.visitors)}`}
              note={d.growth.unknown_origin ? `${n(d.growth.unknown_origin)} not said yet` : undefined}
            />
            <Stat label="Verified" value={n(d.growth.verified)} note={pct(d.growth.verified, d.growth.people) + ' of accounts'} />
            <Stat label="Guides, licence checked" value={n(d.growth.guides)} note={d.growth.guides_waiting ? `${n(d.growth.guides_waiting)} waiting for a check` : undefined} />
          </Group>

          <Group title="Treks">
            <Stat label="Posted" value={n(d.treks.posted)} week={d.treks.posted_week} />
            <Stat label="Upcoming" value={n(d.treks.upcoming)} note={`${n(d.treks.now)} happening now`} />
            <Stat label="Finished · Cancelled" value={`${n(d.treks.finished)} · ${n(d.treks.cancelled)}`} />
            <Stat
              label="Average group fill"
              value={d.treks.avg_fill === null ? '–' : `${Math.round(d.treks.avg_fill * 100)}%`}
              note="Members and Guide over Group size"
            />
            <Stat label="With a Guide" value={n(d.treks.with_guide)} note={`${n(d.treks.without_guide)} without`} />
          </Group>

          <Group title="Joining">
            <Stat label="Requests to join" value={n(d.joining.sent)} week={d.joining.sent_week} />
            <Stat label="Approved" value={n(d.joining.approved)} note={pct(d.joining.approved, d.joining.sent) + ' of requests'} />
            <Stat label="Waiting for the Host" value={n(d.joining.waiting)} note={`${n(d.joining.waitlisted)} on a Waitlist`} />
            <Stat
              label="Declined · Expired · Withdrawn"
              value={`${n(d.joining.declined)} · ${n(d.joining.expired)} · ${n(d.joining.withdrawn)}`}
            />
            <Stat label="Member Invites" value={n(d.joining.invites)} week={d.joining.invites_week} />
          </Group>

          <View style={{ gap: space[3] }}>
            <T v="eyebrow" tone="text2" accessibilityRole="header">
              Each day since launch
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[6] }}>
              <DailyBars title="Sign-ups" days={d.daily} pick={(x) => x.signups} />
              <DailyBars title="Treks posted" days={d.daily} pick={(x) => x.treks} />
              <DailyBars title="Requests to join" days={d.daily} pick={(x) => x.requests} />
            </View>
          </View>

          <View style={{ gap: space[3] }}>
            <T v="eyebrow" tone="text2" accessibilityRole="header">
              How far people get
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[8] }}>
              <Funnel title="Everyone" f={d.funnel.all} />
              <Funnel title="Signed up in the last 7 days" f={d.funnel.week} />
            </View>
            <T v="micro" tone="text3">
              Finished counts only treks whose Host or Guide marked them completed. Unmarked Attendance is not counted.
            </T>
          </View>

          <Group title="Feed and messages">
            <Stat label="Posts" value={n(d.social.posts)} week={d.social.posts_week} />
            <Stat label="Comments" value={n(d.social.comments)} week={d.social.comments_week} />
            <Stat label="Likes" value={n(d.social.likes)} week={d.social.likes_week} />
            <Stat label="Follows" value={n(d.social.follows)} week={d.social.follows_week} />
            <Stat label="Direct messages" value={n(d.social.direct_messages)} week={d.social.direct_messages_week} />
            <Stat label="Group messages" value={n(d.social.group_messages)} week={d.social.group_messages_week} />
          </Group>

          <Group title="Trust and safety">
            <Stat label="Open reports" value={n(d.trust.open_reports)} note={`${n(d.trust.reports_week)} sent in 7 days`} />
            <Stat label="Strikes" value={n(d.trust.strikes)} week={d.trust.strikes_week} />
            <Stat label="Bans in force" value={n(d.trust.bans)} />
            <Stat
              label="Would trek again"
              value={d.trust.would_again === null ? '–' : `${Math.round(d.trust.would_again * 100)}%`}
              note={`From ${n(d.trust.reviews)} Reviews`}
            />
          </Group>

          <Group title="Reach">
            <Stat label="Visits from shared links" value={n(d.reach.visits)} week={d.reach.visits_week} />
            <Stat label="Sign-ups from shared links" value={n(d.reach.signups)} />
            <Stat label="Requests from shared links" value={n(d.reach.join_requests)} note="Details in the Sharing tab" />
          </Group>
        </View>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// people
// ---------------------------------------------------------------------------

type Tri = boolean | null;
const next = (v: Tri): Tri => (v === null ? true : v ? false : null);
const triLabel = (v: Tri, yes: string, no: string, any: string) => (v === null ? any : v ? yes : no);

export function People({ includeTest, onIncludeTest }: { includeTest: boolean; onIncludeTest: (v: boolean) => void }) {
  const wide = useWide();
  const [typed, setTyped] = useState('');
  const [f, setF] = useState<Omit<PeopleFilters, 'includeTest'>>({
    search: '',
    origin: null,
    verified: null,
    guide: null,
    active: null,
    strikes: null,
  });
  const [page, setPage] = useState(0);
  const filters = { ...f, includeTest };
  const people = useStaffPeople(filters, page);
  const rows = people.data ?? [];
  const total = rows[0]?.total ?? 0;

  // A search settles once typing stops; only then is it run and logged.
  const logged = useRef('');
  useEffect(() => {
    const timer = setTimeout(() => {
      const q = typed.trim();
      setF((old) => (old.search === q ? old : { ...old, search: q }));
      setPage(0);
      if (q && q !== logged.current) {
        logged.current = q;
        void logPeopleSearch(q).catch(() => {});
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [typed]);

  const set = (patch: Partial<typeof f>) => {
    setF((old) => ({ ...old, ...patch }));
    setPage(0);
  };

  return (
    <>
      <QueueTitle
        title="People"
        sub="Everyone with an account, newest first. Searches are logged. Phone numbers, emergency contacts and Medical Info stay out of this list."
      />
      <Input accessibilityLabel="Search people" placeholder="Search by name or email" value={typed} onChangeText={setTyped} maxLength={100} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        <Chip
          label={f.origin === null ? 'Locals and Visitors' : f.origin === 'local' ? 'Locals' : 'Visitors'}
          selected={f.origin !== null}
          onPress={() => set({ origin: f.origin === null ? 'local' : f.origin === 'local' ? 'visitor' : null })}
        />
        <Chip label={triLabel(f.verified, 'Verified', 'Not verified', 'Verified or not')} selected={f.verified !== null} onPress={() => set({ verified: next(f.verified) })} />
        <Chip label={triLabel(f.guide, 'Guides', 'Not guides', 'Guides or not')} selected={f.guide !== null} onPress={() => set({ guide: next(f.guide) })} />
        <Chip label={triLabel(f.active, 'Active, 7 days', 'Not active, 7 days', 'Active or not')} selected={f.active !== null} onPress={() => set({ active: next(f.active) })} />
        <Chip label={triLabel(f.strikes, 'Has Strikes', 'No Strikes', 'Strikes or not')} selected={f.strikes !== null} onPress={() => set({ strikes: next(f.strikes) })} />
        <IncludeTest
          value={includeTest}
          onChange={(v) => {
            onIncludeTest(v);
            setPage(0);
          }}
        />
      </View>
      {people.isLoading ? <Loading /> : null}
      <ErrorNote message={people.error?.message} />
      {!people.isLoading && rows.length === 0 ? <T tone="text2">Nobody matches.</T> : null}
      {rows.length ? (
        <T v="small" tone="text2">
          {n(total)} {total === 1 ? 'person' : 'people'}
        </T>
      ) : null}
      <View style={{ gap: space[2], opacity: people.isPlaceholderData ? 0.5 : 1 }}>
        {rows.map((p) => (
          <PersonRow key={p.id} person={p} wide={wide} />
        ))}
      </View>
      <Pager page={page} total={total} onChange={setPage} />
    </>
  );
}

function PersonRow({ person: p, wide }: { person: StaffPerson; wide: boolean }) {
  const mark = useMarkTest();
  const badges = [
    p.is_local === true ? 'Local' : p.is_local === false ? 'Visitor' : null,
    p.verified ? 'Verified' : null,
    p.is_guide ? 'Guide' : null,
    p.is_staff ? 'Staff' : null,
    p.is_test ? 'Test account' : null,
  ].filter(Boolean) as string[];
  const facts = [
    p.country ?? 'No country',
    `Signed up ${when(p.created_at)}`,
    p.last_seen ? `Seen ${when(p.last_seen)}` : 'Not seen yet',
    `Hosted ${n(p.hosted)}`,
    `In ${n(p.joined)} other ${Number(p.joined) === 1 ? 'group' : 'groups'}`,
    Number(p.strikes) ? `${n(p.strikes)} ${Number(p.strikes) === 1 ? 'Strike' : 'Strikes'}` : null,
  ].filter(Boolean);

  return (
    <Card style={{ padding: space[4], gap: space[3], flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch' }}>
      <Link href={`/u/${p.id}`} asChild>
        <Pressable style={{ flexDirection: 'row', gap: space[3], alignItems: 'center', flex: 1 }} accessibilityRole="link">
          <Avatar person={p} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] }}>
              <T v="strong">{p.name || 'No name yet'}</T>
              {badges.map((b) => (
                <Badge key={b} label={b} tone={b === 'Test account' ? 'amber' : b === 'Verified' ? 'green' : 'neutral'} />
              ))}
            </View>
            <T v="small" tone="text2" selectable>
              {p.email ?? 'No email'}
            </T>
            <T v="micro" tone="text3">
              {facts.join(' · ')}
            </T>
          </View>
        </Pressable>
      </Link>
      {!p.is_staff ? (
        <Button
          label={p.is_test ? 'Unmark test account' : 'Mark as test account'}
          size="sm"
          variant="ghost"
          disabled={mark.isPending}
          onPress={() => mark.mutate({ userId: p.id, test: !p.is_test, note: 'From the People list' })}
        />
      ) : null}
      <ErrorNote message={mark.error?.message} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// treks
// ---------------------------------------------------------------------------

const PHASES: { key: TrekPhase | null; label: string }[] = [
  { key: null, label: 'All' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'now', label: 'Happening now' },
  { key: 'finished', label: 'Finished' },
  { key: 'cancelled', label: 'Cancelled' },
];
const PHASE_LABEL: Record<TrekPhase, string> = { upcoming: 'Upcoming', now: 'Happening now', finished: 'Finished', cancelled: 'Cancelled' };
const PHASE_TONE = { upcoming: 'blue', now: 'green', finished: 'neutral', cancelled: 'red' } as const;

export function Treks({ includeTest, onIncludeTest }: { includeTest: boolean; onIncludeTest: (v: boolean) => void }) {
  const wide = useWide();
  const [phase, setPhase] = useState<TrekPhase | null>(null);
  const [page, setPage] = useState(0);
  const treks = useStaffTreks(phase, includeTest, page);
  const rows = treks.data ?? [];
  const total = rows[0]?.total ?? 0;

  return (
    <>
      <QueueTitle title="Treks" sub="Every trek posted, newest first. To take one down, use the report queue." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {PHASES.map((p) => (
          <Chip
            key={p.label}
            label={p.label}
            selected={phase === p.key}
            onPress={() => {
              setPhase(p.key);
              setPage(0);
            }}
          />
        ))}
        <IncludeTest
          value={includeTest}
          onChange={(v) => {
            onIncludeTest(v);
            setPage(0);
          }}
        />
      </View>
      {treks.isLoading ? <Loading /> : null}
      <ErrorNote message={treks.error?.message} />
      {!treks.isLoading && rows.length === 0 ? <T tone="text2">No treks here.</T> : null}
      {rows.length ? (
        <T v="small" tone="text2">
          {n(total)} {total === 1 ? 'trek' : 'treks'}
        </T>
      ) : null}
      <View style={{ gap: space[2], opacity: treks.isPlaceholderData ? 0.5 : 1 }}>
        {rows.map((e) => (
          <TrekRow key={e.id} trek={e} wide={wide} />
        ))}
      </View>
      <Pager page={page} total={total} onChange={setPage} />
    </>
  );
}

function TrekRow({ trek: e, wide }: { trek: StaffTrek; wide: boolean }) {
  const facts = [
    region(e.region as Region).short,
    compactRange(e.start_date, e.end_date),
    `Host ${e.host_name || 'no name'}`,
    `Posted ${when(e.created_at)}`,
  ];
  const size = e.capacity ? `${n(Number(e.members) + (e.has_guide ? 1 : 0))} of ${e.capacity}` : `${n(e.members)} members`;
  return (
    <Link href={`/t/${e.id}`} asChild>
      <Pressable accessibilityRole="link">
        <Card style={{ padding: space[4], gap: space[2], flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] }}>
              <T v="strong">{e.title}</T>
              <Badge label={PHASE_LABEL[e.phase]} tone={PHASE_TONE[e.phase]} />
            </View>
            <T v="micro" tone="text3">
              {facts.join(' · ')}
            </T>
          </View>
          <T v="small" tone="text2">
            {[size, e.has_guide ? 'Guide' : 'No Guide', Number(e.waiting) ? `${n(e.waiting)} waiting` : null].filter(Boolean).join(' · ')}
          </T>
        </Card>
      </Pressable>
    </Link>
  );
}
