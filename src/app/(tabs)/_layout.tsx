import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Camera, Compass, Map, MessageCircle, User } from '@/components/Icon';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, type PressableProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from '@/components/ui';
import { useTheme, useWide, type Theme } from '@/theme';

type IconType = typeof Compass;

function TabButton({
  icon: Icon,
  label,
  isFocused,
  t,
  ...props
}: TabTriggerSlotProps & { icon: IconType; label: string; t: Theme }) {
  return (
    <Pressable {...(props as PressableProps)} accessibilityRole="tab" accessibilityState={{ selected: !!isFocused }} style={styles.tab}>
      <Icon size={23} color={isFocused ? t.text : t.text3} strokeWidth={isFocused ? 2.1 : 1.7} />
      <T v="micro" tone={isFocused ? 'text' : 'text3'}>
        {label}
      </T>
    </Pressable>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();

  const trigger = (name: string, href: string, icon: IconType, label: string): ReactNode => (
    <TabTrigger name={name} href={href as never} asChild>
      <TabButton icon={icon} label={label} t={t} />
    </TabTrigger>
  );

  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      {/* Wide screens use the links in the top bar, so the tab bar is hidden there. */}
      <TabList
        style={StyleSheet.flatten([
          styles.bar,
          { backgroundColor: t.bg, borderTopColor: t.border, paddingBottom: insets.bottom },
          wide && { display: 'none' },
        ])}>
        {trigger('index', '/', Compass, 'Explore')}
        {trigger('feed', '/feed', Camera, 'Feed')}
        {trigger('trips', '/trips', Map, 'My treks')}
        {trigger('inbox', '/inbox', MessageCircle, 'Messages')}
        {trigger('profile', '/profile', User, 'Profile')}
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: 58 },
});
