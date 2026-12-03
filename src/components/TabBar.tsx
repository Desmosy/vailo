import { router } from 'expo-router';
import type { TabTriggerSlotProps } from 'expo-router/ui';
import { Camera, Compass, Map, MessageCircle, User } from '@/components/Icon';
import { StyleSheet, View, type PressableProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUnreadCount } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme, useWide, type Theme } from '@/theme';

import { Tap } from './Motion';
import { T } from './ui';

type IconType = typeof Compass;

/** The five tabs, in order. `name` is the screen's file in app/(tabs). */
export const TABS: { name: string; href: string; icon: IconType; label: string; unread?: boolean }[] = [
  { name: 'index', href: '/', icon: Compass, label: 'Explore' },
  { name: 'feed', href: '/feed', icon: Camera, label: 'Feed' },
  { name: 'trips', href: '/trips', icon: Map, label: 'My treks' },
  { name: 'inbox', href: '/inbox', icon: MessageCircle, label: 'Messages', unread: true },
  { name: 'profile', href: '/profile', icon: User, label: 'Profile' },
];

export function TabButton({
  icon: Icon,
  label,
  isFocused,
  t,
  badge,
  ...props
}: TabTriggerSlotProps & { icon: IconType; label: string; t: Theme; badge?: number }) {
  return (
    <Tap
      {...(props as Omit<PressableProps, 'style' | 'ref'>)}
      scale={0.94}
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

export const tabBarStyle = (t: Theme, bottom: number) => [styles.bar, { backgroundColor: t.bg, borderTopColor: t.border, paddingBottom: bottom }];

/**
 * The same tab bar for phone screens that live outside the tabs, such as a
 * trek page. Someone who lands there from a shared link can still get to the
 * rest of the app. No tab is selected; tapping one opens it.
 */
export function PhoneTabBar() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const unread = useUnreadCount(userId);
  if (wide) return null;
  return (
    <View accessibilityRole="tablist" style={tabBarStyle(t, insets.bottom)}>
      {TABS.map((tab) => (
        <TabButton
          key={tab.name}
          icon={tab.icon}
          label={tab.label}
          t={t}
          badge={tab.unread ? unread : undefined}
          onPress={() => router.navigate(tab.href as never)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1 },
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: 58 },
});
