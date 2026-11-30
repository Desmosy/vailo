import { ChevronLeft, ChevronRight } from '@/components/Icon';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { pstyle, space, useTheme, useWide } from '@/theme';

import { T } from './ui';

/** Section heading with optional detail and controls on the right. */
export function Heading({ children, sub, right, adorn }: { children: string; sub?: string; right?: ReactNode; adorn?: ReactNode }) {
  return (
    <View style={styles.head}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexShrink: 1, gap: 10, flexWrap: 'wrap' }}>
        <T v="chunky" accessibilityRole="header">
          {children}
        </T>
        {adorn}
        {sub ? (
          <T v="small" tone="text2">
            {sub}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** A horizontal shelf of cards with a heading and, on wide screens, arrow buttons. */
export function Shelf({ title, sub, adorn, children }: { title: string; sub?: string; adorn?: ReactNode; children: ReactNode }) {
  const t = useTheme();
  const wide = useWide();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x, setX] = useState(0);
  const [content, setContent] = useState(0);
  const [view, setView] = useState(0);

  const end = Math.max(0, content - view);
  const go = (dir: 1 | -1) => {
    // Move by most of a screenful, never less than one card.
    const next = Math.min(end, Math.max(0, x + dir * Math.max(view * 0.8, 220)));
    ref.current?.scrollTo({ x: next, animated: true });
    setX(next);
  };
  const arrow = (dir: 1 | -1, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir === 1 ? 'Show more' : 'Show previous'}
      disabled={off}
      onPress={() => go(dir)}
      style={pstyle(({ hovered, pressed }) => [
        styles.arrow,
        { borderColor: off ? t.border : t.text, backgroundColor: hovered && !off ? t.pill : t.bg, transform: [{ scale: pressed ? 0.94 : 1 }] },
      ])}>
      {dir === 1 ? <ChevronRight size={18} color={off ? t.text3 : t.text} /> : <ChevronLeft size={18} color={off ? t.text3 : t.text} />}
    </Pressable>
  );

  return (
    <View style={{ gap: space[3] }}>
      <Heading
        sub={sub}
        adorn={adorn}
        right={
          wide && end > 4 ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {arrow(-1, x <= 4)}
              {arrow(1, x >= end - 4)}
            </View>
          ) : null
        }>
        {title}
      </Heading>
      {/* The wrapper is measured, not the ScrollView: its own onLayout is unreliable on web. */}
      <View onLayout={(e) => setView(e.nativeEvent.layout.width)}>
        <ScrollView
          ref={ref}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
          onContentSizeChange={(w) => setContent(w)}
          contentContainerStyle={{ gap: space[4], paddingVertical: 4 }}>
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[4] },
  arrow: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
