import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, shadow, space, useTheme } from '@/theme';

export type SheetStop = 'peek' | 'half' | 'full';

/**
 * A sheet over a full-screen map that you pull up for more (phones). Three
 * resting places: a peek at the bottom, half the screen, and nearly all of it.
 * Dragging works on the handle and the header; the body scrolls.
 */
export function PullUpSheet({
  height,
  peek = 168,
  header,
  children,
  onVisible,
}: {
  /** Height of the area the sheet lives in. */
  height: number;
  /** How much shows when it is down. */
  peek?: number;
  header?: ReactNode;
  children: ReactNode;
  /** How much of the sheet is showing, so the map can keep its subject clear. */
  onVisible?: (px: number) => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const stops = useMemo(
    () => ({ peek: peek + insets.bottom, half: Math.round(height * 0.5), full: Math.round(height - 12) }),
    [height, peek, insets.bottom],
  );
  const [stop, setStop] = useState<SheetStop>('peek');
  const [shown] = useState(() => new Animated.Value(stops.peek));

  useEffect(() => {
    Animated.spring(shown, { toValue: stops[stop], useNativeDriver: false, bounciness: 2 }).start();
    onVisible?.(stops[stop]);
  }, [stop, stops, shown, onVisible]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4,
        onPanResponderMove: (_e, g) => shown.setValue(Math.min(stops.full, Math.max(stops.peek, stops[stop] - g.dy))),
        onPanResponderRelease: (_e, g) => {
          const now = stops[stop] - g.dy;
          // A flick goes one step in its direction; otherwise snap to the nearest.
          const order: SheetStop[] = ['peek', 'half', 'full'];
          const i = order.indexOf(stop);
          let next: SheetStop;
          if (g.vy < -0.6) next = order[Math.min(2, i + 1)];
          else if (g.vy > 0.6) next = order[Math.max(0, i - 1)];
          else next = order.reduce((b, s) => (Math.abs(stops[s] - now) < Math.abs(stops[b] - now) ? s : b), 'peek' as SheetStop);
          if (next === stop) Animated.spring(shown, { toValue: stops[next], useNativeDriver: false, bounciness: 2 }).start();
          setStop(next);
        },
      }),
    [stops, stop, shown],
  );

  const cycle = () => setStop((s) => (s === 'peek' ? 'half' : s === 'half' ? 'full' : 'peek'));

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: shown,
          backgroundColor: t.bg,
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
        },
        shadow,
      ]}>
      <View {...pan.panHandlers}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={stop === 'full' ? 'Lower the sheet' : 'Pull the sheet up'}
          onPress={cycle}
          style={{ alignItems: 'center', paddingTop: space[2], paddingBottom: space[2] }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.borderStrong }} />
        </Pressable>
        {header ? <View style={{ paddingHorizontal: space[4], paddingBottom: space[2] }}>{header}</View> : null}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: space[4], paddingBottom: space[8] + insets.bottom, gap: space[4] }}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </Animated.View>
  );
}
