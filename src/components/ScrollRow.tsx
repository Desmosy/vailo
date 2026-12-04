import { ChevronLeft, ChevronRight } from '@/components/Icon';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { Tap } from './Motion';

const FADE = 48;

// Web only: fade the edge(s) that have more to scroll to.
const mask = (left: boolean, right: boolean) => {
  if (Platform.OS !== 'web' || (!left && !right)) return null;
  const g = `linear-gradient(to right, ${left ? `transparent, #000 ${FADE}px` : '#000'}, ${right ? `#000 calc(100% - ${FADE}px), transparent` : '#000'})`;
  return { maskImage: g, WebkitMaskImage: g } as object;
};

/**
 * A row of chips that scrolls sideways, and shows that it does: the edge with
 * more fades out and gets a round arrow that scrolls it along.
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
      style={({ hovered }) => [styles.arrow, dir === 1 ? { right: 0 } : { left: 0 }, { borderColor: t.border, backgroundColor: hovered ? t.pill : t.bg }]}>
      {dir === 1 ? <ChevronRight size={16} color={t.text} /> : <ChevronLeft size={16} color={t.text} />}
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
  arrow: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
