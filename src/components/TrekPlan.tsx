import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { canAskForBeds, NightStay } from '@/components/Stays';
import { Badge, Button, Card, ErrorNote, SectionTitle, T } from '@/components/ui';
import { EXPERIENCE } from '@/lib/catalog';
import { addDays, weekday } from '@/lib/format';
import { useRoutePack } from '@/lib/routePack';
import { stayByNight, useStayRequests } from '@/lib/stays';
import { PACE_LABEL, PACE_LEVEL, useCloseSuggestion, usePlanSuggestions, type Pace, type PlanDay, type PlanSuggestion } from '@/lib/trekPlan';
import type { Event, Experience } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/** Relaxed (green), Steady (grey), Fast (red). Shown everywhere the trek appears. */
export function PaceBadge({ pace }: { pace: Pace | null | undefined }) {
  if (!pace) return null;
  return <Badge label={PACE_LABEL[pace].label} tone={PACE_LABEL[pace].tone} />;
}

const fmt = (n: number) => n.toLocaleString('en-US');

/** One day of a plan in a line: "5.9 km · up 930 m · down 280 m · about 4 h". */
export function dayLine(d: PlanDay) {
  if (d.kind === 'rest') return `Rest day in ${d.to}, to get used to the height`;
  if (d.kind === 'travel') return d.from === d.to ? `Spare day in ${d.to}` : `${d.from} → ${d.to}, ${d.via ?? 'by road'}`;
  const parts = [`${d.km} km`, `up ${fmt(d.up_m)} m`, `down ${fmt(d.down_m)} m`, `about ${d.hours} h`];
  return `${parts.join(' · ')}${d.via ? ` (${d.via})` : ''}`;
}

/**
 * The Trek Plan on the trek page, for everyone: where the group sleeps each
 * night, how hard each day is, and the Pace with its reasons. The map and the
 * teahouses stay in the Route Pack.
 */
export function WhereWeSleep({
  event,
  isHost,
  isGuide = false,
  inGroup = false,
  groupSize = 1,
}: {
  event: Event;
  isHost: boolean;
  isGuide?: boolean;
  /** Members going, the Host and the Guide see Stay Requests. */
  inGroup?: boolean;
  groupSize?: number;
}) {
  const t = useTheme();
  const plan = event.plan_days;
  const stays = useStayRequests(event.id, inGroup && !!event.route_pack && !!plan);
  const byNight = stayByNight(stays.data);
  // The Host picks Teahouses from the Route Pack when asking for beds.
  const pack = useRoutePack(event.id, isHost && !!event.route_pack && !!plan && canAskForBeds(event));
  const teahousesAt = (stop: string) => (pack.data?.pack.places ?? []).filter((p) => p.kind === 'teahouse' && p.near === stop);
  const suggestions = usePlanSuggestions(event.id, (isHost || isGuide) && !!event.route_pack);
  const pending = (suggestions.data ?? []).filter((x) => x.status === 'pending');
  const extras = (
    <>
      {isHost ? pending.map((x) => <SuggestionCard key={x.id} event={event} suggestion={x} />) : null}
      {isGuide && event.route_pack ? <GuideSide event={event} latest={suggestions.data?.[0]} /> : null}
    </>
  );
  if (!plan) {
    if (!(isHost || isGuide) || !event.route_pack) return null;
    return (
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Pick where the group sleeps each night. People can see how hard each day is before they ask to join.">Where we sleep</SectionTitle>
        {isHost ? <Button label="Make the Trek Plan" onPress={() => router.push(`/plan/${event.id}`)} /> : null}
        {extras}
      </View>
    );
  }
  const pace = event.pace ?? plan.metrics.pace;
  return (
    <View style={{ gap: space[3] }}>
      <SectionTitle>Where we sleep</SectionTitle>
      <PaceSummary pace={pace} reasons={event.plan_reasons ?? []} />
      <View style={{ gap: space[2] }}>
        {plan.days.map((d) => (
          <View key={d.day} style={{ flexDirection: 'row', gap: space[3] }}>
            <View style={{ width: 52 }}>
              <T v="label">Day {d.day}</T>
              <T v="micro" tone="text3">
                {weekday(addDays(event.start_date, d.day - 1))}
              </T>
            </View>
            <View style={{ flex: 1, gap: 2, paddingBottom: space[2], borderBottomWidth: 1, borderBottomColor: t.border }}>
              <T v="strong">
                {d.sleep ? `Sleep at ${d.sleep.name}` : `Back to ${d.to}`}
                {d.sleep?.ele ? <T tone="text2">{` · ${fmt(d.sleep.ele)} m`}</T> : null}
              </T>
              <T v="small" tone="text2">
                {dayLine(d)}
              </T>
              {d.warning ? (
                <View style={{ backgroundColor: t.redBg, borderRadius: radius.sm, padding: space[2], marginTop: 2 }}>
                  <T v="small" tone="red">
                    {d.warning}
                  </T>
                </View>
              ) : null}
              {inGroup && event.route_pack && d.sleep && d.sleep.ele != null ? (
                <NightStay
                  event={event}
                  night={d.day}
                  stopName={d.sleep.name}
                  request={byNight.get(d.day)}
                  isHost={isHost}
                  teahouses={teahousesAt(d.sleep.name)}
                  groupSize={groupSize}
                />
              ) : null}
            </View>
          </View>
        ))}
      </View>
      {isHost ? <Button label="Change the Trek Plan" variant="secondary" onPress={() => router.push(`/plan/${event.id}`)} /> : null}
      {extras}
    </View>
  );
}

/** What a suggestion changes, night by night, in words. */
function changesOf(event: Event, x: PlanSuggestion) {
  const now = event.plan_days?.days ?? [];
  const next = x.plan.days;
  const out: string[] = [];
  if ((event.route_variant ?? null) !== (x.variant ?? null)) out.push(`Way in: ${x.plan.way.replace(/^From /, 'from ')}`);
  const nights = Math.max(now.length, next.length) - 1;
  for (let i = 0; i < nights; i++) {
    const a = now[i]?.sleep?.name;
    const b = next[i]?.sleep?.name;
    if (a !== b) out.push(`Night ${i + 1}: ${b ?? 'no night'}${a ? ` instead of ${a}` : ''}`);
  }
  if (now.length && next.length !== now.length) out.push(`${next.length} days instead of ${now.length}`);
  return out;
}

/** The Host's view of a Guide's waiting suggestion. */
function SuggestionCard({ event, suggestion: x }: { event: Event; suggestion: PlanSuggestion }) {
  const t = useTheme();
  const close = useCloseSuggestion(event.id);
  const who = event.guide_assignment?.guide?.name.split(' ')[0] ?? 'Your guide';
  const changes = changesOf(event, x);
  return (
    <Card style={{ padding: space[4], gap: space[2], borderColor: t.blue, borderWidth: 1.5 }}>
      <T v="strong">{who} suggests a different plan</T>
      {x.note ? <T v="small">&ldquo;{x.note}&rdquo;</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
        {event.pace ? <PaceBadge pace={event.pace} /> : null}
        {event.pace ? <T v="small" tone="text2">→</T> : null}
        <PaceBadge pace={x.pace} />
      </View>
      {changes.length ? (
        <View style={{ gap: 2 }}>
          {changes.slice(0, 6).map((c) => (
            <T key={c} v="small" tone="text2">
              {c}
            </T>
          ))}
          {changes.length > 6 ? (
            <T v="small" tone="text3">
              and {changes.length - 6} more
            </T>
          ) : null}
        </View>
      ) : (
        <T v="small" tone="text2">
          Same nights as your plan.
        </T>
      )}
      <T v="small" tone="text3">
        Nothing changes unless you accept it. Accepting opens it in the editor, so you can adjust it before saving.
      </T>
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button label="Look at it" size="sm" onPress={() => router.push(`/plan/${event.id}?suggestion=${x.id}`)} />
        <Button label="Decline" size="sm" variant="secondary" loading={close.isPending} onPress={() => close.mutate({ id: x.id, as: 'host' })} />
      </View>
      <ErrorNote message={close.error?.message} />
    </Card>
  );
}

/** The Guide's side: suggest a change, and what happened to the last one. */
function GuideSide({ event, latest }: { event: Event; latest?: PlanSuggestion }) {
  const close = useCloseSuggestion(event.id);
  const host = event.host?.name.split(' ')[0] ?? 'The host';
  const status =
    latest?.status === 'pending'
      ? `Your suggestion is waiting for ${host}.`
      : latest?.status === 'accepted'
        ? `${host} accepted your last suggestion.`
        : latest?.status === 'declined'
          ? `${host} kept their plan last time.`
          : null;
  return (
    <Card style={{ padding: space[4], gap: space[2] }}>
      <T v="strong">As the guide</T>
      <T v="small" tone="text2">
        {status ?? `You know this route. Suggest where the group should sleep, and ${host} decides.`}
      </T>
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button
          label={latest?.status === 'pending' ? 'Change my suggestion' : 'Suggest a change'}
          size="sm"
          variant="secondary"
          onPress={() => router.push(`/plan/${event.id}`)}
        />
        {latest?.status === 'pending' ? (
          <Button label="Withdraw it" size="sm" variant="secondary" loading={close.isPending} onPress={() => close.mutate({ id: latest.id, as: 'guide' })} />
        ) : null}
      </View>
      <ErrorNote message={close.error?.message} />
    </Card>
  );
}

export function PaceSummary({ pace, reasons }: { pace: Pace; reasons: string[] }) {
  const t = useTheme();
  const tone = PACE_LABEL[pace].tone;
  const bg = tone === 'red' ? t.redBg : tone === 'green' ? t.greenBg : t.pill;
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.md, padding: space[4], gap: space[1] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
        <PaceBadge pace={pace} />
        <T v="small" tone="text2">
          For {EXPERIENCE[PACE_LEVEL[pace]].toLowerCase()}
          {PACE_LEVEL[pace] === 'new' ? ' and up' : ''}
        </T>
      </View>
      <T v="strong" tone={tone === 'red' ? 'red' : 'text'}>
        {PACE_LABEL[pace].blurb}
      </T>
      {reasons.length ? (
        <T v="small" tone="text2">
          Why: {reasons.join('; ')}.
        </T>
      ) : null}
    </View>
  );
}

/**
 * Before asking to join a Fast or warned plan: the risky days spelled out and
 * a tick to say you've read them. The server refuses the request without it.
 */
export function PlanCheck({
  event,
  experience,
  checked,
  onChange,
}: {
  event: Event;
  experience: Experience | null | undefined;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useTheme();
  const pace = event.pace;
  if (!pace || !event.plan_days || (pace !== 'fast' && event.plan_warnings === 0)) return null;
  const risky = event.plan_days.days.filter((d) => d.warning || d.hours > 7);
  const below = experience && PACE_LEVEL[pace] !== 'new' && rank(experience) < rank(PACE_LEVEL[pace]);
  return (
    <Card style={{ padding: space[4], gap: space[2], borderColor: t.red, borderWidth: 1.5 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <PaceBadge pace={pace} />
        <T v="strong">Read this before you ask</T>
      </View>
      {risky.map((d) => (
        <T key={d.day} v="small" tone="text2">
          <T v="small" tone="text">
            Day {d.day}:{' '}
          </T>
          {d.warning ?? `${d.hours} h of walking, ${d.from} → ${d.to}.`}
        </T>
      ))}
      {below ? (
        <View style={{ backgroundColor: t.amberBg, borderRadius: radius.sm, padding: space[2] }}>
          <T v="small" tone="amber">
            Your profile says {EXPERIENCE[experience!].toLowerCase()}. This pace is meant for {EXPERIENCE[PACE_LEVEL[pace]].toLowerCase()}. The host will see that.
          </T>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        onPress={() => onChange(!checked)}
        style={{ flexDirection: 'row', gap: space[2], alignItems: 'flex-start', paddingTop: space[1] }}>
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 5,
            borderWidth: 1.5,
            borderColor: t.text,
            backgroundColor: checked ? t.text : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 1,
          }}>
          {checked ? <T style={{ color: t.bg, fontSize: 13, lineHeight: 14 }}>✓</T> : null}
        </View>
        <T v="small" style={{ flex: 1 }}>
          I have read the days above, I know how I handle long days and height, and I am fit for this pace.
        </T>
      </Pressable>
    </Card>
  );
}

const rank = (e: Experience) => ({ new: 0, some: 1, seasoned: 2 })[e];
