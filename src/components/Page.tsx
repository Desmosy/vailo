import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { onSectionPress, type Section } from '@/lib/signals';
import { HEADER, space, useTheme, useWide } from '@/theme';

import { Footer } from './Footer';

const PULL = 64;

/**
 * Scrolling page with a centered column and, unless turned off, the site footer.
 * On wide screens the header floats over the top of the page, so the page
 * leaves room for it and scrolling works with the pointer anywhere.
 */
export function Page({
  children,
  maxWidth = 1360,
  footer = true,
  resetKey,
  section,
  onRefresh,
}: {
  children: ReactNode;
  maxWidth?: number;
  footer?: boolean;
  /** When this value changes the page jumps back to the top (used when filters change). */
  resetKey?: string;
  /** The section this page is the front of. Pressing that section again scrolls to the top and reloads. */
  section?: Section;
  /** Reloads what the page shows. Turns on pull to refresh. */
  onRefresh?: () => unknown;
}) {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pull, setPull] = useState(0);
  const reload = useRef(onRefresh);
  const busy = useRef(false);

  useEffect(() => {
    reload.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    ref.current?.scrollTo({ y: 0, animated: false });
  }, [resetKey]);

  // Shows the spinner for at least a moment, so a fast reload still reads as one.
  const refresh = useCallback(async () => {
    if (!reload.current || busy.current) return;
    busy.current = true;
    setRefreshing(true);
    try {
      await Promise.all([reload.current(), new Promise((done) => setTimeout(done, 500))]);
    } catch {
      // The page shows its own error.
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!section) return;
    return onSectionPress((name) => {
      if (name !== section) return;
      ref.current?.scrollTo({ y: 0, animated: true });
      refresh();
    });
  }, [section, refresh]);

  // Web has no built-in pull to refresh inside a scrolling view, so follow the finger here.
  const canPull = !!onRefresh;
  useEffect(() => {
    if (Platform.OS !== 'web' || !canPull) return;
    const node = (ref.current as unknown as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.();
    if (!node) return;
    let startY: number | null = null;
    let far = 0;
    const start = (e: TouchEvent) => {
      startY = node.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
      far = 0;
    };
    const move = (e: TouchEvent) => {
      if (startY == null) return;
      if (node.scrollTop > 0) {
        startY = null;
        far = 0;
        setPull(0);
        return;
      }
      far = Math.max(0, Math.min(PULL * 1.4, (e.touches[0].clientY - startY) / 2));
      setPull(far);
    };
    const end = () => {
      if (far >= PULL) refresh();
      startY = null;
      far = 0;
      setPull(0);
    };
    node.addEventListener('touchstart', start, { passive: true });
    node.addEventListener('touchmove', move, { passive: true });
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', end);
    return () => {
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', end);
      node.removeEventListener('touchcancel', end);
    };
  }, [canPull, refresh]);

  const room = Platform.OS === 'web' ? (refreshing ? 44 : pull) : 0;

  return (
    <ScrollView
      ref={ref}
      style={{ flex: 1, backgroundColor: t.bg }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh && Platform.OS !== 'web' ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.text2} /> : undefined}
      contentContainerStyle={{ paddingTop: wide ? HEADER : 0, paddingBottom: (footer && wide ? 0 : space[12]) + insets.bottom, alignItems: 'center' }}>
      {room > 0 ? (
        <View accessibilityLiveRegion="polite" style={{ height: room, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6, overflow: 'hidden' }}>
          <View style={{ opacity: refreshing ? 1 : Math.min(1, pull / PULL), transform: [{ rotate: refreshing ? '0deg' : `${pull * 4}deg` }] }}>
            <ActivityIndicator animating={refreshing || pull >= PULL} hidesWhenStopped={false} color={t.text2} accessibilityLabel="Reloading" />
          </View>
        </View>
      ) : null}
      <View style={{ width: '100%', maxWidth, paddingHorizontal: wide ? space[6] : space[4], paddingTop: wide ? space[3] : space[2] }}>
        {children}
        {/* Phones have the tab bar; the footer's links live on the Profile tab (SiteLinks). */}
        {footer && wide ? <Footer /> : null}
      </View>
    </ScrollView>
  );
}
