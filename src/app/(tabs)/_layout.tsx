import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Camera, Compass, Map, MessageCircle, User } from '@/components/Icon';
import { pressSection, type Section } from '@/lib/signals';
import type { ReactNode } from 'react';
import { StyleSheet, View, type PressableProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tap } from '@/components/Motion';
import { T } from '@/components/ui';
import { useUnreadMessages } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme, useWide, type Theme } from '@/theme';

type IconType = typeof Compass;

function TabButton({
  icon: Icon,
  label,
  isFocused,
  t,
  badge,
  hidden,
  section,
  onPress,
  ...props
}: TabTriggerSlotProps & { icon: IconType; label: string; t: Theme; badge?: number; hidden?: boolean; section: Section }) {
  // The route still has to be listed for the tabs to know it, so a hidden tab is only not drawn.
  if (hidden) return <View style={{ display: 'none' }} />;
  return (
    <Tap
      {...(props as Omit<PressableProps, 'style' | 'ref'>)}
      scale={0.94}
      onPress={(e) => {
        // Already here: back to the top and reload.
        if (isFocused) pressSection(section);
        onPress?.(e);
      }}
      accessibilityRole="tab"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      accessibilityState={{ selected: !!isFocused }}
      style={styles.tab}>
      <View>
        <Icon size={23} color={isFocused ? t.text : t.text3} strokeWidth={isFocused ? 2.1 : 1.7} />
        {badge ? <View style={[styles.dot, { backgroundColor: t.accent, borderColor: t.bg }]} /> : null}
      </View>
      <T v="micro" tone={isFocused ? 'text' : 'text3'}>
        {label}
      </T>
    </Tap>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const unreadMessages = useUnreadMessages(userId);

  const trigger = (name: string, href: string, icon: IconType, label: string, badge?: number, hidden?: boolean): ReactNode => (
    <TabTrigger name={name} href={href as never} asChild>
      <TabButton icon={icon} label={label} t={t} badge={badge} hidden={hidden} section={name as Section} />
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
        {/* Signed out, only Explore and Sign in mean anything. */}
        {trigger('feed', '/feed', Camera, 'Feed', 0, !userId)}
        {trigger('trips', '/trips', Map, 'My treks', 0, !userId)}
        {trigger('inbox', '/inbox', MessageCircle, 'Messages', unreadMessages, !userId)}
        {trigger('profile', '/profile', User, userId ? 'Profile' : 'Sign in')}
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1 },
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: 58 },
});
