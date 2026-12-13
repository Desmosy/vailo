import { router } from 'expo-router';
import { Heart, HeartFull } from '@/components/Icon';
import { haptic } from '@/lib/haptics';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { useSaved, useToggleSave } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DIFFICULTY, seasonFor, type Route } from '@/lib/catalog';
import { durationLabel, metres } from '@/lib/format';
import type { Event } from '@/lib/types';
import { font, radius, sans, space, useTheme, useWide } from '@/theme';

import { posterInk } from './Poster';
import { T } from './ui';
import { Beat, Tap } from './Motion';

/** The numbers people look for first, in one row. */
export function Stats({ event, going }: { event: Event; going: number }) {
  const t = useTheme();
  const wide = useWide();
  const stats: [string, string][] = [
    [durationLabel(event.start_date, event.end_date), 'Length'],
    ...(event.max_altitude_m ? [[metres(event.max_altitude_m), 'Highest point'] as [string, string]] : []),
    [DIFFICULTY[event.difficulty].label, 'Difficulty'],
    [event.capacity ? `${going} of ${event.capacity}` : `${going}`, 'Going'],
    ...(event.budget_usd != null ? [[`$${event.budget_usd.toLocaleString('en-US')}`, 'Rough cost each'] as [string, string]] : []),
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: wide ? space[10] : space[6], rowGap: space[4], paddingVertical: space[5], borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.border }}>
      {stats.map(([value, label]) => (
        <View key={label}>
          <T style={[font.h1, { fontSize: wide ? 26 : 21, lineHeight: wide ? 30 : 25, letterSpacing: -0.8 }]}>{value}</T>
          <T v="small" tone="text2">
            {label}
          </T>
        </View>
      ))}
    </View>
  );
}

/** Height of each stop along the way, as a filled line chart: the host's own stops, or the route's usual ones. */
export function AltitudeProfile({ route, event }: { route?: Route | null; event: Event }) {
  const t = useTheme();
  const ink = posterInk(event.region);
  const [w, setW] = useState(0);
  const H = 220;
  const pad = { l: 8, r: 8, t: 30, b: 8 };
  const stops = event.stops ?? route?.stops ?? [];
  if (stops.length < 2) return null;
  const max = Math.max(...stops.map((s) => s[1]));
  const min = Math.min(...stops.map((s) => s[1]));
  const lo = Math.max(0, min - (max - min) * 0.25);
  const x = (i: number) => pad.l + (i / (stops.length - 1)) * (w - pad.l - pad.r);
  // A host can enter stops that are all the same height; keep the scale from dividing by zero.
  const y = (m: number) => pad.t + (1 - (m - lo) / Math.max(1, max - lo)) * (H - pad.t - pad.b);
  const line = stops.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[1]).toFixed(1)}`).join(' ');
  const top = stops.findIndex((s) => s[1] === max);
  const fill = ink.bg === '#191613' ? t.accent : ink.bg;

  return (
    <View style={{ gap: space[4] }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
        {w > 0 ? (
          <Svg width={w} height={H}>
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={f} x1={0} x2={w} y1={pad.t + f * (H - pad.t - pad.b)} y2={pad.t + f * (H - pad.t - pad.b)} stroke={t.border} strokeWidth={1} />
            ))}
            <Path d={`${line} L${x(stops.length - 1)} ${H} L${x(0)} ${H} Z`} fill={fill} opacity={0.16} />
            <Path d={line} fill="none" stroke={fill} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
            {stops.map((s, i) => (
              <Circle key={s[0]} cx={x(i)} cy={y(s[1])} r={i === top ? 7 : 4.5} fill={i === top ? fill : t.bg} stroke={fill} strokeWidth={3} />
            ))}
            <SvgText
              x={x(top) > w - 110 ? w - 2 : x(top) < 110 ? 2 : x(top)}
              y={y(max) - 14}
              textAnchor={x(top) > w - 110 ? 'end' : x(top) < 110 ? 'start' : 'middle'} fontFamily={sans.bold} fontSize={14} fill={t.text}>
              {`${stops[top][0]}, ${metres(max)}`}
            </SvgText>
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {stops.map((s, i) => (
          <View key={s[0]} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.soft, borderRadius: radius.pill, paddingLeft: 6, paddingRight: 14, height: 36 }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center' }}>
              <T v="micro" tone="onPrimary">
                {i + 1}
              </T>
            </View>
            <T v="label">{s[0]}</T>
            <T v="small" tone="text2">
              {metres(s[1])}
            </T>
          </View>
        ))}
      </View>
      <T v="small" tone="text3">
        {event.stops
          ? 'The stops the host has planned, with rough heights.'
          : `The usual stops on the ${route?.name} route, with rounded heights. This group's plan may differ, so read the host's plan.`}
      </T>
    </View>
  );
}

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** Season strip and the permits the route normally needs. */
export function BeforeYouGo({ event, route }: { event: Event; route?: Route }) {
  const t = useTheme();
  const month = Number(event.start_date.slice(5, 7)) - 1;
  const season = seasonFor(event.region);
  return (
    <View style={{ gap: space[5] }}>
      <View style={{ gap: space[2] }}>
        <T v="h3">Trekking season</T>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {MONTHS.map((m, i) => {
            const good = season.months.good.includes(i);
            const fair = season.months.fair.includes(i);
            return (
              <View key={i} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <View style={{ alignSelf: 'stretch', height: 34, borderRadius: 6, backgroundColor: good ? t.green : fair ? t.greenBg : t.pill, borderWidth: i === month ? 3 : 0, borderColor: t.text }} />
                <T v="micro" tone={i === month ? 'text' : 'text3'}>
                  {m}
                </T>
              </View>
            );
          })}
        </View>
        <T v="small" tone="text2">
          {season.note} The outlined month is when this trek leaves.
        </T>
      </View>
      {route && route.permits.length > 0 ? (
        <View style={{ gap: space[2] }}>
          <T v="h3">Permits and guides</T>
          {route.permits.map((p) => (
            <View key={p} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} />
              <T>{p}</T>
            </View>
          ))}
          <T style={{ marginTop: space[1] }}>{route.guide}</T>
          <T v="small" tone="text2">
            Permit and guide rules change. Check the current ones with the Nepal Tourism Board or a registered agency before you go.
          </T>
        </View>
      ) : null}
      <Pressable accessibilityRole="link" onPress={() => router.push('/safety')}>
        <T v="label" tone="accent" style={{ textDecorationLine: 'underline' }}>
          Read: staying safe with people you have just met
        </T>
      </Pressable>
    </View>
  );
}

/** Heart button. Saves the event to "My treks" for later. */
export function SaveButton({ eventId, bare }: { eventId: string; bare?: boolean }) {
  const t = useTheme();
  const { userId } = useAuth();
  const saved = useSaved(userId);
  const toggle = useToggleSave(userId);
  const on = saved.data?.has(eventId) ?? false;
  const [plays, setPlays] = useState(0);

  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={on ? 'Remove from saved' : 'Save this trek'}
      accessibilityState={{ selected: on }}
      onPress={(e) => {
        e.preventDefault?.();
        e.stopPropagation?.();
        if (!userId) router.push('/sign-in');
        else {
          if (!on) setPlays((n) => n + 1);
          haptic.tap();
          toggle.mutate({ eventId, saved: on });
        }
      }}
      style={
        bare
          ? { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: -3, marginRight: -4 }
          : { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 32, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1.5, borderColor: t.text, backgroundColor: t.bg, flex: 1 }
      }>
      <Beat plays={plays}>{on ? <HeartFull size={bare ? 19 : 16} color="#E5352B" /> : <Heart size={bare ? 19 : 16} />}</Beat>
      {bare ? null : <T v="label">{on ? 'Saved' : 'Save'}</T>}
    </Tap>
  );
}
