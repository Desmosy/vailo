import { ChevronLeft, ChevronRight } from '@/components/Icon';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { Tap } from './Motion';

// The fade runs over FADE px and is fully clear for the last GUTTER px, where
// the chevron sits, so the chevron never lands on a chip's text.
const FADE = 64;
const GUTTER = 20;

// Web only: fade the edge(s) that have more to scroll to.
const mask = (left: boolean, right: boolean) => {
  if (Platform.OS !== 'web' || (!left && !right)) return null;
  const g = `linear-gradient(to right, ${left ? `transparent ${GUTTER}px, #000 ${FADE}px` : '#000'}, ${right ? `#000 calc(100% - ${FADE}px), transparent calc(100% - ${GUTTER}px)` : '#000'})`;
  return { maskImage: g, WebkitMaskImage: g } as object;
};

/**
 * A row of chips that scrolls sideways, and shows that it does: the edge with
 * more fades out, with a quiet chevron in the fade that scrolls it along.
 */
export function ScrollRow({ children, style, gap = 6 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  const t = useTheme();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x, setX] = useState(0);
  const [content, setContent] = useState(0);
  const [view, setView] = useState(0);

  const end = Math.max(0, content - view);
  const more = { left: x > 4, right: end - x > 4 };
  const go = (dir: 1 | -1) => {
    const next = Math.min(end, Math.max(0, x + dir * Math.max(view * 0.7, 160)));
    ref.current?.scrollTo({ x: next, animated: true });
    setX(next);
  };
  const arrow = (dir: 1 | -1) => (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={dir === 1 ? 'Show more filters' : 'Show previous filters'}
      onPress={() => go(dir)}
      scale={0.92}
      hitSlop={10}
      style={({ hovered }) => [styles.arrow, dir === 1 ? { right: -4 } : { left: -4 }, { opacity: hovered ? 1 : 0.55 }]}>
      {dir === 1 ? <ChevronRight size={18} color={t.text} /> : <ChevronLeft size={18} color={t.text} />}
    </Tap>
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
      {more.left ? arrow(-1) : null}
      {more.right ? arrow(1) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  arrow: { position: 'absolute', width: 24, height: 32, alignItems: 'center', justifyContent: 'center' },
});
