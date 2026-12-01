import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ChevronDown } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { dayLine, PaceSummary } from '@/components/TrekPlan';
import { Button, Card, Empty, ErrorNote, Loading, T } from '@/components/ui';
import { useEvent } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { addDays, shortDate, weekday } from '@/lib/format';
import { useRoutePack } from '@/lib/routePack';
import { planDays, stopsOf, suggestedNights, useEventNights, useSavePlan, type PlanPack } from '@/lib/trekPlan';
import { radius, space, useTheme } from '@/theme';

const OFF = '__off';

/** The Host's Trek Plan: where the group sleeps each night, with each day's numbers as they choose. */
export default function PlanEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, ready } = useAuth();
  const event = useEvent(id);
  const pack = useRoutePack(id, ready && !!userId);
  const nights = useEventNights(id);

  let body;
  if (!ready || event.isLoading || pack.isLoading || nights.isLoading) body = <Loading />;
  else if (!event.data || event.data.host_id !== userId)
    body = <Empty title="Only the host can change this" body="The Trek Plan is set by the host of the trek." action={<Button label="Back" onPress={() => router.back()} />} />;
  else if (!pack.data)
    body = <Empty title="This trek has no Route Pack" body="A Trek Plan needs the Route Pack, which the Vailo team switches on." action={<Button label="Back" onPress={() => router.back()} />} />;
  else {
    const count = Math.round((Date.parse(event.data.end_date) - Date.parse(event.data.start_date)) / 86400000);
    const saved = (nights.data ?? []).map((n) => n.stop_id);
    body = (
      <Editor
        eventId={id}
        start={event.data.start_date}
        minLevel={event.data.min_level}
        pack={{ ...(pack.data.pack as unknown as PlanPack) }}
        initial={saved.length === count ? saved : suggestedNights(pack.data.pack as unknown as PlanPack, count)}
        savedCount={count}
        hasPlan={saved.length > 0}
      />
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Trek Plan" />
      <Page maxWidth={760} footer={false}>
        {body}
      </Page>
    </View>
  );
}

function Editor({
  eventId,
  start,
  minLevel,
  pack,
  initial,
  hasPlan,
  savedCount,
}: {
  eventId: string;
  start: string;
  minLevel: string;
  pack: PlanPack;
  initial: (string | null)[];
  hasPlan: boolean;
  /** The trek's nights now. Adding or dropping nights moves the end date. */
  savedCount: number;
}) {
  const t = useTheme();
  const [nights, setNights] = useState(initial);
  const [ack, setAck] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);
  const [askAck, setAskAck] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const save = useSavePlan(eventId);
  const result = useMemo(() => planDays(pack, nights), [pack, nights]);
  const offName = pack.off_trail ?? 'Off the trail';
  const options = useMemo(
    () => [...stopsOf(pack).map((s) => ({ value: s.id, label: `${s.name}${s.ele ? ` · ${s.ele.toLocaleString('en-US')} m` : ''}` })), { value: OFF, label: `${offName} (off the trail)` }],
    [pack, offName],
  );
  const needsAck = result.pace === 'fast' || result.warnings > 0;

  const setNight = (i: number, v: string) => {
    setAck(false);
    setNights((n) => n.map((x, j) => (j === i ? (v === OFF ? null : v) : x)));
  };
  // A rest night: stay a second night where the group slept before the big
  // climb. It uses up a spare night off the trail at the end if there is one,
  // and otherwise makes the trek a day longer.
  const addRest = (i: number) => {
    setAck(false);
    setNights((n) => {
      const next = [...n.slice(0, i), n[i - 1], ...n.slice(i)];
      const spare = next.lastIndexOf(null);
      if (spare > i) next.splice(spare, 1);
      return next;
    });
  };
  const addNight = () => {
    setAck(false);
    setNights((n) => [...n, null]);
  };
  const dropNight = () => {
    setAck(false);
    setNights((n) => (n.length > 1 ? n.slice(0, -1) : n));
  };
  const lengthChanged = nights.length !== savedCount;
  const spareLeft = (i: number) => nights.lastIndexOf(null) > i;

  const submit = () => {
    setDone(null);
    save.mutate(
      { nights, acknowledge: ack, keepMinLevel: keepOpen },
      {
        onSuccess: (r) => {
          if (r.needs_acknowledgement) {
            setAskAck(true);
            return;
          }
          setDone(
            r.kind === 'big'
              ? 'Saved. This is a big change, so everyone going has been asked to reconfirm, and can drop out with no penalty.'
              : r.kind === 'small'
                ? 'Saved. Everyone going has been told.'
                : 'Saved.',
          );
        },
      },
    );
  };

  return (
    <View style={{ gap: space[5] }}>
      <View style={{ gap: space[1] }}>
        <T v="h1">trek plan</T>
        <T tone="text2">
          Pick where the group sleeps each night. Each day&apos;s distance, climb and hours update as you go, and the pace is worked out from them. Everyone
          can see this plan on the trek page.
        </T>
      </View>

      <PaceSummary pace={result.pace} reasons={result.reasons} />
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap', alignItems: 'center' }}>
        <T v="label">
          {nights.length} nights · ends {weekday(addDays(start, nights.length))} {shortDate(addDays(start, nights.length))}
        </T>
        <Button label="Add a night" variant="secondary" size="sm" onPress={addNight} />
        <Button label="Drop the last night" variant="secondary" size="sm" disabled={nights.length <= 1} onPress={dropNight} />
        <Button
          label="Start from the suggested days"
          variant="secondary"
          size="sm"
          onPress={() => {
            setAck(false);
            setNights(suggestedNights(pack, nights.length));
          }}
        />
      </View>

      <View style={{ gap: space[3] }}>
        {result.days.map((d, i) => (
          <Card key={d.day} style={{ padding: space[4], gap: space[2], borderColor: d.warning ? t.red : t.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <T v="eyebrow" tone="text3">
                Day {d.day} · {weekday(addDays(start, i))} {shortDate(addDays(start, i))}
              </T>
              {d.hours ? (
                <T v="label" tone={d.hours > 7 ? 'red' : 'text2'}>
                  about {d.hours} h
                </T>
              ) : null}
            </View>
            <T v="small" tone="text2">
              {d.kind === 'rest' || d.kind === 'travel' ? '' : `${d.from} → ${d.to}. `}
              {dayLine(d)}
            </T>
            {d.warning ? (
              <View style={{ backgroundColor: t.redBg, borderRadius: radius.sm, padding: space[3], gap: space[2] }}>
                <T v="small" tone="red">
                  {d.warning}
                </T>
                {i > 0 && nights[i - 1] ? (
                  <Button
                    label={`Add a night at ${options.find((o) => o.value === nights[i - 1])?.label.split(' · ')[0]} first${spareLeft(i) ? '' : ' (one day longer)'}`}
                    size="sm"
                    variant="secondary"
                    onPress={() => addRest(i)}
                  />
                ) : null}
              </View>
            ) : null}
            {i < nights.length ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
                <T v="label">Night {d.day}: sleep at</T>
                <Menu label={`Where the group sleeps on night ${d.day}`} options={options} value={nights[i] ?? OFF} onChange={(v) => setNight(i, v)} width={300}>
                  {() => (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: t.text }}>
                      <T v="label">{options.find((o) => o.value === (nights[i] ?? OFF))?.label}</T>
                      <ChevronDown size={14} color={t.text} />
                    </View>
                  )}
                </Menu>
              </View>
            ) : (
              <T v="label" tone="text2">
                Last day: home
              </T>
            )}
          </Card>
        ))}
      </View>

      {askAck && needsAck ? (
        <Card style={{ padding: space[4], gap: space[3], borderColor: t.red, borderWidth: 1.5 }}>
          <T v="strong" tone="red">
            This is a {result.pace === 'fast' ? 'fast' : 'demanding'} plan
          </T>
          <T v="small" tone="text2">
            People who join will see the pace and the risky days, and must confirm they have read them. Be honest about your own experience too: altitude
            sickness can hit fit, experienced people.
          </T>
          <Tick checked={ack} onChange={setAck} label="I understand this pace, and I have walked and slept at this height before." />
          {result.pace === 'fast' && minLevel === 'new' ? (
            <Tick
              checked={keepOpen}
              onChange={setKeepOpen}
              label="Keep it open to people new to trekking. (Otherwise new trekkers can't ask to join a Fast plan.)"
            />
          ) : null}
        </Card>
      ) : null}

      {lengthChanged ? (
        <View style={{ backgroundColor: t.amberBg, borderRadius: radius.md, padding: space[4], gap: 2 }}>
          <T v="strong" tone="amber">
            The trek gets {nights.length > savedCount ? 'longer' : 'shorter'}
          </T>
          <T v="small" tone="text2">
            It now ends on {weekday(addDays(start, nights.length))} {shortDate(addDays(start, nights.length))}. Moving the dates is a big change: everyone going
            is asked to reconfirm, and can drop out with no penalty.
          </T>
        </View>
      ) : null}
      <ErrorNote message={save.error?.message} />
      {done ? (
        <View style={{ backgroundColor: t.greenBg, borderRadius: radius.md, padding: space[4], gap: space[2] }}>
          <T tone="green">{done}</T>
          <Button label="Back to the trek" size="sm" variant="secondary" onPress={() => router.replace(`/t/${eventId}`)} />
        </View>
      ) : null}
      <Button
        label={hasPlan ? 'Save the plan' : 'Save and show it on the trek'}
        size="lg"
        full
        loading={save.isPending}
        disabled={askAck && needsAck && !ack}
        onPress={submit}
      />
    </View>
  );
}

function Tick({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={{ flexDirection: 'row', gap: space[2], alignItems: 'flex-start' }}>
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
        {label}
      </T>
    </Pressable>
  );
}
