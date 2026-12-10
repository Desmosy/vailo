import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ChevronLeft, ChevronRight } from '@/components/Icon';
import { useTheme } from '@/theme';

/**
 * A row that scrolls sideways and shows that it does: the edge with more
 * behind it fades out and carries a small arrow, which also scrolls the row.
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
  const moreLeft = x > 4;
  const moreRight = x < end - 4;

  const nudge = (dir: 1 | -1) => ref.current?.scrollTo({ x: Math.min(end, Math.max(0, x + dir * view * 0.6)), animated: true });

  const edge = (dir: 1 | -1) => (
    <View pointerEvents="box-none" style={[styles.edge, dir === 1 ? { right: 0 } : { left: 0 }]}>
      <LinearGradient
        pointerEvents="none"
        colors={dir === 1 ? [`${t.bg}00`, t.bg] : [t.bg, `${t.bg}00`]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={dir === 1 ? 'Scroll right' : 'Scroll left'}
        hitSlop={6}
        onPress={() => nudge(dir)}
        style={[styles.arrow, { backgroundColor: t.bg, borderColor: t.border }, dir === 1 ? { right: 0 } : { left: 0 }]}>
        {dir === 1 ? <ChevronRight size={14} color={t.text} /> : <ChevronLeft size={14} color={t.text} />}
      </Pressable>
    </View>
  );

  return (
    // The wrapper is measured, not the ScrollView: its own onLayout is unreliable on web.
    <View style={[{ minWidth: 0 }, style]} onLayout={(e) => setView(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
        onContentSizeChange={(w) => setContent(w)}
        contentContainerStyle={{ gap, alignItems: 'center' }}>
        {children}
      </ScrollView>
      {moreLeft ? edge(-1) : null}
      {moreRight ? edge(1) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', top: 0, bottom: 0, width: 44, justifyContent: 'center' },
  arrow: { position: 'absolute', width: 24, height: 24, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
