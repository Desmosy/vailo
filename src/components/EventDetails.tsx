import { router } from 'expo-router';
import { Heart, HeartFull } from '@/components/Icon';
import { haptic } from '@/lib/haptics';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';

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
  // The host's own stops win over the route's usual ones.
  const stops = event.stops ?? route?.stops ?? [];
  const n = stops.length;
  if (n < 2) return null;
  const max = Math.max(...stops.map((s) => s[1]));
  const min = Math.min(...stops.map((s) => s[1]));
  const top = stops.findIndex((s) => s[1] === max);

  // Every stop is named on the chart when there is room. Names go above their dot; when
  // neighbours are too close they take turns above and below the line (the summit always
  // above). An end of the route whose line climbs away from it is named below, so its
  // label does not sit on the line. When even that would overlap, as on most phones, dots
  // carry the number of their stop in the list under the chart, and only the summit is named.
  const spacing = w > 0 ? (w - 16) / (n - 1) : 0;
  const widthOf = (i: number) => Math.max(stops[i][0].length * 7.4, metres(stops[i][1]).length * 6.6) + 12;
  const labelW = Math.max(...stops.map((_, i) => widthOf(i)));
  const mode: 'above' | 'alternate' | 'numbers' = labelW <= spacing ? 'above' : labelW <= spacing * 2 ? 'alternate' : 'numbers';
  const side = stops.map((_, i) => mode === 'alternate' && Math.abs(i - top) % 2 === 1);
  if (mode !== 'numbers' && n > 1) {
    // Left and right extents of stop i's label, given where it is anchored.
    const span = (i: number) => (i === 0 ? [0, widthOf(i)] : i === n - 1 ? [-widthOf(i), 0] : [-widthOf(i) / 2, widthOf(i) / 2]).map((d) => i * spacing + d);
    const clear = (a: number, b: number) => span(a)[1] + 6 <= span(b)[0];
    if (stops[1][1] > stops[0][1] && (!side[1] || clear(0, 1))) side[0] = true;
    if (stops[n - 2][1] > stops[n - 1][1] && n - 1 !== top && (!side[n - 2] || clear(n - 2, n - 1))) side[n - 1] = true;
  }
  const below = (i: number) => side[i];
  const anyBelow = side.some(Boolean);
  const H = mode === 'numbers' ? 220 : anyBelow ? 270 : 240;
  const pad = { l: 8, r: 8, t: mode === 'numbers' ? 30 : 50, b: anyBelow ? 46 : 12 };

  const lo = Math.max(0, min - (max - min) * 0.25);
  const x = (i: number) => pad.l + (i / (n - 1)) * (w - pad.l - pad.r);
  // A host can enter stops that are all the same height; keep the scale from dividing by zero.
  const y = (m: number) => pad.t + (1 - (m - lo) / Math.max(1, max - lo)) * (H - pad.t - pad.b);
  const line = stops.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[1]).toFixed(1)}`).join(' ');
  const fill = ink.bg === '#191613' ? t.accent : ink.bg;
  const anchor = (i: number) => (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle');
  // Ends line up with their dot; above the line they may reach a little past it.
  const ax = (i: number) => (side[i] ? x(i) : i === 0 ? x(i) - 6 : i === n - 1 ? x(i) + 6 : x(i));

  // Text with a halo in the page colour, so it stays readable where it crosses the line.
  // Below the line the halo takes the colour of the shaded area, so it does not show as a patch.
  const tinted = mix(t.bg, fill, 0.16);
  const label = (key: string, tx: number, ty: number, text: string, a: 'start' | 'middle' | 'end', size: number, bold: boolean, tone: string, halo = t.bg) => (
    <G key={key}>
      <SvgText x={tx} y={ty} textAnchor={a} fontFamily={bold ? sans.bold : sans.regular} fontSize={size} fill={halo} stroke={halo} strokeWidth={4} strokeLinejoin="round">
        {text}
      </SvgText>
      <SvgText x={tx} y={ty} textAnchor={a} fontFamily={bold ? sans.bold : sans.regular} fontSize={size} fill={tone}>
        {text}
      </SvgText>
    </G>
  );

  return (
    <View style={{ gap: space[4] }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
        {w > 0 ? (
          <Svg width={w} height={H}>
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={f} x1={0} x2={w} y1={pad.t + f * (H - pad.t - pad.b)} y2={pad.t + f * (H - pad.t - pad.b)} stroke={t.border} strokeWidth={1} />
            ))}
            <Path d={`${line} L${x(n - 1)} ${H} L${x(0)} ${H} Z`} fill={fill} opacity={0.16} />
            <Path d={line} fill="none" stroke={fill} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
            {stops.map((s, i) =>
              mode === 'numbers' && i !== top ? (
                <G key={i}>
                  <Circle cx={x(i)} cy={y(s[1])} r={9} fill={t.bg} stroke={fill} strokeWidth={2.5} />
                  <SvgText x={x(i)} y={y(s[1]) + 4} textAnchor="middle" fontFamily={sans.bold} fontSize={11} fill={t.text}>
                    {String(i + 1)}
                  </SvgText>
                </G>
              ) : (
                <Circle key={i} cx={x(i)} cy={y(s[1])} r={i === top ? 7 : 4.5} fill={i === top ? fill : t.bg} stroke={fill} strokeWidth={3} />
              ),
            )}
            {mode === 'numbers'
              ? label(
                  'top',
                  x(top) > w - 110 ? w - 2 : x(top) < 110 ? 2 : x(top),
                  y(max) - 14,
                  `${stops[top][0]}, ${metres(max)}`,
                  x(top) > w - 110 ? 'end' : x(top) < 110 ? 'start' : 'middle',
                  14,
                  true,
                  t.text,
                )
              : stops.map((s, i) => {
                  const cy = y(s[1]);
                  const down = below(i);
                  const nameY = down ? cy + 24 : cy - 28;
                  return (
                    <G key={`l${s[0]}`}>
                      {label(`n${i}`, ax(i), nameY, s[0], anchor(i), i === top ? 13 : 12, true, t.text, down ? tinted : t.bg)}
                      {label(`h${i}`, ax(i), nameY + 14, metres(s[1]), anchor(i), 11, false, t.text2, down ? tinted : t.bg)}
                    </G>
                  );
                })}
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {stops.map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.soft, borderRadius: radius.pill, paddingLeft: 6, paddingRight: 14, height: 36 }}>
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

/** Blend two #rrggbb colours: a share of b over a. Anything else returns a unchanged. */
function mix(a: string, b: string, share: number) {
  const rgb = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)) : null);
  const ca = rgb(a);
  const cb = rgb(b);
  if (!ca || !cb) return a;
  return `#${ca.map((v, k) => Math.round(v + (cb[k] - v) * share).toString(16).padStart(2, '0')).join('')}`;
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
