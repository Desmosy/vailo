import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ChevronLeft, ChevronRight } from '@/components/Icon';
import { useTheme } from '@/theme';

import { Tap } from './Motion';

// The fade runs over FADE px and is fully clear for the last GUTTER px, where
// the chevron sits, so the chevron never lands on a chip's text.
const FADE = 64;
const GUTTER = 20;

// Web: the row itself fades out at the edge(s) with more to scroll to, so chip
// borders dissolve rather than being painted over.
const mask = (left: boolean, right: boolean) => {
  if (Platform.OS !== 'web' || (!left && !right)) return null;
  const g = `linear-gradient(to right, ${left ? `transparent ${GUTTER}px, #000 ${FADE}px` : '#000'}, ${right ? `#000 calc(100% - ${FADE}px), transparent calc(100% - ${GUTTER}px)` : '#000'})`;
  return { maskImage: g, WebkitMaskImage: g } as object;
};

/**
 * A row that scrolls sideways and shows that it does: the edge with more
 * behind it fades out, with a chevron in the fade that scrolls the row along.
 */
export function HintScroll({
  children,
  style,
  gap = 6,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  const t = useTheme();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [x, setX] = useState(0);
  const end = Math.max(0, content - view);
  const more = { left: x > 4, right: end - x > 4 };

  const go = (dir: 1 | -1) => {
    const next = Math.min(end, Math.max(0, x + dir * Math.max(view * 0.7, 160)));
    ref.current?.scrollTo({ x: next, animated: true });
    setX(next);
  };

  const edge = (dir: 1 | -1) => (
    <View pointerEvents="box-none" style={[styles.edge, dir === 1 ? { right: 0 } : { left: 0 }]}>
      {/* Native has no CSS mask, so the fade is painted in the page colour instead. */}
      {Platform.OS !== 'web' ? (
        <LinearGradient
          pointerEvents="none"
          colors={dir === 1 ? [`${t.bg}00`, t.bg, t.bg] : [t.bg, t.bg, `${t.bg}00`]}
          locations={dir === 1 ? [0, 1 - GUTTER / FADE, 1] : [0, GUTTER / FADE, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <Tap
        accessibilityRole="button"
        accessibilityLabel={dir === 1 ? 'Scroll right' : 'Scroll left'}
        onPress={() => go(dir)}
        scale={0.92}
        hitSlop={10}
        style={({ hovered }) => [styles.arrow, dir === 1 ? { right: -4 } : { left: -4 }, { opacity: hovered ? 1 : 0.55 }]}>
        {dir === 1 ? <ChevronRight size={18} color={t.text} /> : <ChevronLeft size={18} color={t.text} />}
      </Tap>
    </View>
  );

  return (
    // The wrapper is measured, not the ScrollView: its own onLayout is unreliable on web.
    <View style={[{ minWidth: 0, justifyContent: 'center' }, style]} onLayout={(e) => setView(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
        onContentSizeChange={(w) => setContent(w)}
        style={mask(more.left, more.right)}
        contentContainerStyle={{ gap, alignItems: 'center' }}>
        {children}
      </ScrollView>
      {more.left ? edge(-1) : null}
      {more.right ? edge(1) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', top: 0, bottom: 0, width: FADE, justifyContent: 'center' },
  arrow: { position: 'absolute', width: 24, height: 32, alignItems: 'center', justifyContent: 'center' },
});
