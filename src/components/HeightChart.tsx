import { useMemo, useState } from 'react';
import { Platform, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg';

import { T } from '@/components/ui';
import { useTheme } from '@/theme';

type Profile = [number, number, ...number[]][];

/**
 * Height along the trail. Full size under the map (drag or hover to move a dot
 * along the trail on the map), or small on each day card. Going down, the
 * range runs backwards (from > to) and the chart reads left to right as walked.
 */
export function HeightChart({
  profile,
  color,
  from,
  to,
  height = 140,
  stops = [],
  highest,
  compact = false,
  onScrub,
}: {
  profile: Profile;
  color: string;
  from?: number;
  to?: number;
  height?: number;
  /** Named points to mark on the line, by km. */
  stops?: { km: number; name: string }[];
  /** The quoted height of the top (satellite heights run a little low at summits). */
  highest?: number;
  /** Small: no labels, no interaction. */
  compact?: boolean;
  onScrub?: (km: number | null) => void;
}) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);

  const start = from ?? profile[0][0];
  const end = to ?? profile[profile.length - 1][0];
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const points = useMemo(() => profile.filter((p) => p[0] >= lo - 0.05 && p[0] <= hi + 0.05), [profile, lo, hi]);
  const minE = Math.min(...points.map((p) => p[1]));
  const maxE = Math.max(...points.map((p) => p[1]));
  const padTop = compact ? 4 : 18;
  const padBottom = compact ? 2 : 22;
  const h = height - padTop - padBottom;
  // Keep gentle days looking gentle: never stretch less than 300 m over the full height.
  const span = Math.max(maxE - minE, 300);
  const x = (km: number) => (hi === lo ? 0 : ((start <= end ? km - lo : hi - km) / (hi - lo)) * w);
  const y = (e: number) => padTop + h - ((e - minE) / span) * h;

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  const area = points.length ? `${line} L${x(points[points.length - 1][0]).toFixed(1)},${padTop + h} L${x(points[0][0]).toFixed(1)},${padTop + h} Z` : '';

  const kmAt = (px: number) => {
    const f = Math.min(1, Math.max(0, px / (w || 1)));
    return start <= end ? lo + f * (hi - lo) : hi - f * (hi - lo);
  };
  const eleAt = (km: number) => points.reduce((b, p) => (Math.abs(p[0] - km) < Math.abs(b[0] - km) ? p : b), points[0])[1];
  const scrub = (px: number | null) => {
    const km = px == null ? null : Math.round(kmAt(px) * 10) / 10;
    setAt(km);
    onScrub?.(km);
  };
  const pxOf = (e: GestureResponderEvent) => {
    const ne = e.nativeEvent as unknown as { locationX?: number; clientX?: number };
    const target = e.currentTarget as unknown as { getBoundingClientRect?: () => { left: number } };
    if (Platform.OS === 'web' && ne.clientX != null && target?.getBoundingClientRect) return ne.clientX - target.getBoundingClientRect().left;
    return ne.locationX ?? 0;
  };

  // Stop names, skipping any that would crowd the one before.
  const labels = stops
    .filter((s) => s.km >= lo - 0.05 && s.km <= hi + 0.05)
    .sort((a, b) => x(a.km) - x(b.km))
    .reduce<{ km: number; name: string }[]>((kept, s) => {
      const prev = kept[kept.length - 1];
      return !prev || x(s.km) - x(prev.km) > 80 ? [...kept, s] : kept;
    }, []);

  const interactive = !compact && !!onScrub;
  const handlers = interactive
    ? {
        onStartShouldSetResponder: () => true,
        onMoveShouldSetResponder: () => true,
        onResponderGrant: (e: GestureResponderEvent) => scrub(pxOf(e)),
        onResponderMove: (e: GestureResponderEvent) => scrub(pxOf(e)),
        onResponderRelease: () => {},
        onPointerMove: (e: GestureResponderEvent) => scrub(pxOf(e)),
        onPointerLeave: () => scrub(null),
      }
    : {};

  return (
    <View style={{ gap: 4 }}>
      {compact ? null : (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T v="micro" tone="text3">
            {at == null ? `${Math.round(highest ?? maxE).toLocaleString('en-US')} m high point` : `${at} km · ${Math.round(eleAt(at)).toLocaleString('en-US')} m`}
          </T>
          <T v="micro" tone="text3">
            {interactive ? (Platform.OS === 'web' ? 'Point at the chart to follow the trail' : 'Drag along the chart') : ''}
          </T>
        </View>
      )}
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }} {...(handlers as object)}>
        {w > 0 && points.length > 1 ? (
          <Svg width={w} height={height} pointerEvents="none">
            <Defs>
              <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.32} />
                <Stop offset="1" stopColor={color} stopOpacity={0.04} />
              </LinearGradient>
            </Defs>
            <Path d={area} fill="url(#fill)" />
            <Path d={line} stroke={color} strokeWidth={compact ? 2 : 2.5} fill="none" strokeLinejoin="round" />
            {labels.map((s) => (
              <Circle key={s.name} cx={x(s.km)} cy={y(eleAt(s.km))} r={compact ? 2.5 : 3.5} fill={t.text} stroke="#FFFFFF" strokeWidth={1.5} />
            ))}
            {at != null ? (
              <>
                <Line x1={x(at)} x2={x(at)} y1={padTop} y2={padTop + h} stroke={t.text} strokeWidth={1} strokeDasharray="3 3" />
                <Circle cx={x(at)} cy={y(eleAt(at))} r={5} fill={color} stroke="#FFFFFF" strokeWidth={2.5} />
              </>
            ) : null}
          </Svg>
        ) : null}
        {compact || w === 0
          ? null
          : labels.map((s) => (
              <T
                key={s.name}
                v="micro"
                tone="text2"
                numberOfLines={1}
                style={{ position: 'absolute', bottom: 0, left: Math.min(Math.max(0, x(s.km) - 38), w - 76), width: 76, textAlign: 'center' }}>
                {s.name.replace(' Base Camp', ' BC')}
              </T>
            ))}
      </View>
    </View>
  );
}
