import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HEADER, space, useTheme, useWide } from '@/theme';

import { Footer } from './Footer';

/**
 * Scrolling page with a centered column and, unless turned off, the site footer.
 * Phones never get the footer: the tab bar does its job, and its Vailo links
 * live on the Profile tab instead (SiteLinks).
 * On wide screens the header floats over the top of the page, so the page
 * leaves room for it and scrolling works with the pointer anywhere.
 */
export function Page({
  children,
  maxWidth = 1360,
  footer = true,
  resetKey,
}: {
  children: ReactNode;
  maxWidth?: number;
  footer?: boolean;
  /** When this value changes the page jumps back to the top (used when filters change). */
  resetKey?: string;
}) {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    ref.current?.scrollTo({ y: 0, animated: false });
  }, [resetKey]);

  return (
    <ScrollView
      ref={ref}
      style={{ flex: 1, backgroundColor: t.bg }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: wide ? HEADER : 0, paddingBottom: (footer && wide ? 0 : space[12]) + insets.bottom, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth, paddingHorizontal: wide ? space[6] : space[4], paddingTop: wide ? space[3] : space[2] }}>
        {children}
        {footer && wide ? <Footer /> : null}
      </View>
    </ScrollView>
  );
}
