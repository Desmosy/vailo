import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Camera, Compass, Map, MessageCircle, User } from '@/components/Icon';
import { useUnreadMessages } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme, useWide } from '@/theme';

import { Tap } from './Motion';
import { T } from './ui';

/**
 * The tab bar for phone screens that live outside the tabs, such as a trek
 * page. Someone who lands there from a shared link can still get to the rest
 * of the app. No tab is selected; tapping one opens it.
 */
export function PhoneTabBar() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const unreadMessages = useUnreadMessages(userId);
  if (wide) return null;
  // Signed out, only Explore and Sign in mean anything, as on the tabs themselves.
  const tabs = [
    { href: '/', icon: Compass, label: 'Explore' },
    ...(userId
      ? [
          { href: '/feed', icon: Camera, label: 'Feed' },
          { href: '/trips', icon: Map, label: 'My treks' },
          { href: '/inbox', icon: MessageCircle, label: 'Messages' },
        ]
      : []),
    { href: '/profile', icon: User, label: userId ? 'Profile' : 'Sign in' },
  ];
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: t.bg, borderTopColor: t.border, paddingBottom: insets.bottom }]}>
      {tabs.map(({ href, icon: Icon, label }) => (
        <Tap key={href} scale={0.94} accessibilityRole="tab" accessibilityLabel={label} onPress={() => router.navigate(href as never)} style={styles.tab}>
          <View>
            <Icon size={23} color={t.text3} strokeWidth={1.7} />
            {href === '/inbox' && unreadMessages ? <View style={[styles.dot, { backgroundColor: t.accent, borderColor: t.bg }]} /> : null}
          </View>
          <T v="micro" tone="text3">
            {label}
          </T>
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1 },
  dot: { position: 'absolute', top: -2, right: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: 58 },
});
