import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ago } from '@/components/SafetySection';
import { Badge, Button, Card, ErrorNote, Input, T } from '@/components/ui';
import { useCheckIn, useCheckIns } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eventState } from '@/lib/event';
import { addDays, weekday } from '@/lib/format';
import type { RoutePack } from '@/lib/routePack';
import { aheadToday, leftToday, onTrail, teahousesAt, todaysLeg, useHere } from '@/lib/today';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

const fmt = (n: number) => n.toLocaleString('en-US');

/**
 * Today, for the people on the trek while it is on: today's walk, where you
 * are and what is left to tonight's Stop, what is next on the trail, tonight's
 * teahouses, and a Check-in that says where you were.
 */
export function TodayPanel({
  pack,
  event,
  day,
  onPick,
  onHere,
}: {
  pack: RoutePack;
  event: Event;
  day: number;
  /** Show a place on the map. */
  onPick: (placeId: string) => void;
  /** Mark where the person is on the map and the height chart. */
  onHere: (km: number | null) => void;
}) {
  const t = useTheme();
  const leg = useMemo(() => todaysLeg(pack, event, day), [pack, event, day]);
  const { here, busy, error, locate } = useHere();
  const where = useMemo(() => (here ? onTrail(pack, here) : null), [pack, here]);
  const left = where && where.offM < 400 ? leftToday(pack, leg, where.km) : null;
  const ahead = useMemo(() => aheadToday(pack, leg, where && where.offM < 400 ? where.km : null), [pack, leg, where]);
  const teahouses = leg.tonight ? teahousesAt(pack, leg.tonight) : [];
  const onTheTrail = leg.fromKm != null;

  const find = async () => {
    const h = await locate();
    const w = h ? onTrail(pack, h) : null;
    onHere(w && w.offM < 400 ? w.km : null);
  };

  return (
    <View style={{ gap: space[4] }}>
      {/* Today's walk */}
      <View style={{ gap: space[1] }}>
        <T v="eyebrow" tone="text3">
          Day {leg.day} of {leg.of} · {weekday(addDays(event.start_date, leg.day - 1))}
        </T>
        <T v="h2">
          {leg.kind === 'rest' ? `Rest day in ${leg.to}` : leg.kind === 'travel' ? (leg.from === leg.to ? `Spare day in ${leg.to}` : `${leg.from} to ${leg.to}`) : `${leg.from} to ${leg.to}`}
        </T>
        {leg.kind !== 'rest' ? (
          <T v="small" tone="text2">
            {leg.fromKm == null ? 'Off the trail today.' : `${leg.km} km · up ${fmt(leg.up)} m · down ${fmt(leg.down)} m · about ${leg.hours} h`}
          </T>
        ) : (
          <T v="small" tone="text2">
            A day to get used to the height. A short walk up and back down helps.
          </T>
        )}
        {leg.warning ? (
          <View style={{ backgroundColor: t.redBg, borderRadius: radius.sm, padding: space[3], marginTop: space[1] }}>
            <T v="small" tone="red">
              {leg.warning}
            </T>
          </View>
        ) : null}
      </View>

      {/* Where you are */}
      {onTheTrail ? (
        <Card style={{ padding: space[4], gap: space[2] }}>
          <T v="strong">Where you are</T>
          {where ? (
            <T v="small" tone="text2">
              {where.offM >= 400
                ? `You are ${where.label}. Head back to the trail before you rely on these numbers.`
                : left?.outside
                  ? `You are ${where.label}, outside today's walk.`
                  : left?.arrived
                    ? `You are ${where.label}. You have arrived for tonight.`
                    : left
                      ? `You are ${where.label}. ${left.km} km left to ${leg.to}: up ${fmt(left.up)} m, down ${fmt(left.down)} m, about ${left.hours} h.`
                      : `You are ${where.label}.`}
              {here?.accuracy && here.accuracy > 150 ? ` (rough fix, within about ${fmt(here.accuracy)} m)` : ''}
            </T>
          ) : (
            <T v="small" tone="text2">
              Uses your phone&apos;s GPS, which works with no signal.
            </T>
          )}
          <Button label={where ? 'Find me again' : 'Find me on the trail'} size="sm" variant="secondary" loading={busy} onPress={find} style={{ alignSelf: 'flex-start' }} />
          <ErrorNote message={error ?? undefined} />
        </Card>
      ) : null}

      {/* Next on the trail */}
      {ahead.length ? (
        <View style={{ gap: space[2] }}>
          <T v="strong">Next on the trail</T>
          {ahead.slice(0, 3).map((a) => {
            const danger = a.warning?.level === 'danger';
            return (
              <Pressable
                key={a.place.id}
                accessibilityRole="button"
                onPress={() => onPick(a.place.id)}
                style={{
                  backgroundColor: danger ? t.redBg : a.place.kind === 'hazard' ? t.amberBg : t.pill,
                  borderRadius: radius.md,
                  padding: space[3],
                  gap: 2,
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
                  <Badge label={a.place.kind === 'checkpoint' ? 'Permit check' : danger ? 'Danger' : 'Take care'} tone={danger ? 'red' : a.place.kind === 'hazard' ? 'amber' : 'neutral'} />
                  <T v="label" tone="text2">
                    {a.inKm < 0.2 ? 'here' : `in ${a.inKm} km`}
                  </T>
                </View>
                <T v="strong" tone={danger ? 'red' : 'text'}>
                  {a.place.name}
                </T>
                {a.warning ? (
                  <T v="small" tone="text2" numberOfLines={3}>
                    {a.warning.body}
                  </T>
                ) : a.place.kind === 'checkpoint' ? (
                  <T v="small" tone="text2">
                    Have your permits ready.
                  </T>
                ) : a.place.note ? (
                  <T v="small" tone="text2" numberOfLines={3}>
                    {a.place.note}
                  </T>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Tonight */}
      {leg.tonight ? (
        <View style={{ gap: space[2] }}>
          <Pressable accessibilityRole="button" onPress={() => onPick(leg.tonight!.id)}>
            <T v="strong">
              Tonight: {leg.tonight.name}
              {leg.tonight.ele ? <T tone="text2">{` · ${fmt(leg.tonight.ele)} m`}</T> : null}
            </T>
          </Pressable>
          {teahouses.length ? (
            <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
              {teahouses.map((h) => (
                <Pressable
                  key={h.id}
                  accessibilityRole="button"
                  onPress={() => onPick(h.id)}
                  style={{ borderWidth: 1, borderColor: t.border, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 12 }}>
                  <T v="label">{h.name}</T>
                </Pressable>
              ))}
            </View>
          ) : (
            <T v="small" tone="text2">
              No teahouses listed here yet. Ask your guide or the last lodge.
            </T>
          )}
        </View>
      ) : null}

      <TodayCheckIn event={event} label={where?.label ?? null} here={here} locate={locate} pack={pack} />
    </View>
  );
}

/** "I'm OK", with where you are if the phone can tell. */
function TodayCheckIn({
  event,
  pack,
  here,
  label,
  locate,
}: {
  event: Event;
  pack: RoutePack;
  here: ReturnType<typeof useHere>['here'];
  label: string | null;
  locate: ReturnType<typeof useHere>['locate'];
}) {
  const t = useTheme();
  const { userId } = useAuth();
  const s = eventState(event, userId);
  const list = useCheckIns(event.id, true);
  const checkIn = useCheckIn(event.id);
  const [note, setNote] = useState('');
  const [withPlace, setWithPlace] = useState(true);
  const [done, setDone] = useState(false);
  const mine = (list.data ?? []).find((c) => c.user_id === userId);
  const canGroup = s.isHost || s.guideInChat;

  const send = async (group: boolean) => {
    setDone(false);
    let h = here;
    let place = label;
    if (withPlace && !h) {
      h = await locate();
      place = h ? (onTrail(pack, h)?.label ?? null) : null;
    }
    checkIn.mutate(
      { note: note.trim(), group, here: withPlace && h ? { ...h, place } : null },
      {
        onSuccess: () => {
          setNote('');
          setDone(true);
        },
      },
    );
  };

  return (
    <Card style={{ padding: space[4], gap: space[3] }}>
      <T v="strong">Check in</T>
      <T v="small" tone="text2">
        {done
          ? 'Done. Your group and your emergency contact can see it.'
          : mine
            ? `Your last check-in was ${ago(mine.created_at)}${mine.place ? `, ${mine.place}` : ''}.`
            : 'Let your group and your emergency contact know you are OK.'}
      </T>
      <Input accessibilityLabel="Short note, optional" placeholder="Short note, optional" value={note} onChangeText={setNote} maxLength={200} />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: withPlace }}
        onPress={() => setWithPlace(!withPlace)}
        style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 5,
            borderWidth: 1.5,
            borderColor: t.text,
            backgroundColor: withPlace ? t.text : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {withPlace ? <T style={{ color: t.bg, fontSize: 13, lineHeight: 14 }}>✓</T> : null}
        </View>
        <T v="small" style={{ flex: 1 }}>
          Add where I am{label ? ` (${label})` : ''}
        </T>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button label="I'm OK" loading={checkIn.isPending && !checkIn.variables?.group} onPress={() => send(false)} />
        {canGroup ? (
          <Button
            label="Check in the whole group"
            variant="secondary"
            loading={checkIn.isPending && !!checkIn.variables?.group}
            onPress={() => send(true)}
          />
        ) : null}
      </View>
      <ErrorNote
        message={
          checkIn.error
            ? /fetch|network/i.test(checkIn.error.message)
              ? 'No signal, so it did not go through. Try again when you have signal.'
              : checkIn.error.message
            : undefined
        }
      />
    </Card>
  );
}
