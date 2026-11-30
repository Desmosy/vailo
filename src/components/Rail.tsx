import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { IconName } from '@/lib/icons';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { RAIL, font, pstyle, useTheme } from '@/theme';

import { Icon } from './Icon';
import { Avatar, T } from './ui';

/** Side navigation for wide screens: icon with its name underneath. It never moves or covers the page. */
export function Rail() {
  const t = useTheme();
  const path = usePathname();
  const { userId, profile } = useAuth();
  const requireAuth = useRequireAuth();

  const item = (label: string, icon: IconName | ReactNode, active: boolean, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={pstyle(({ hovered }) => [styles.item, { backgroundColor: active ? t.pill : hovered ? t.soft : 'transparent' }])}>
      {typeof icon === 'string' ? <Icon name={icon as IconName} size={26} /> : icon}
      <T v="micro" tone={active ? 'text' : 'text2'} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );

  return (
    <View style={[styles.rail, { backgroundColor: t.bg, borderRightColor: t.border }]}>
      <Pressable accessibilityRole="link" accessibilityLabel="Vailo home" onPress={() => router.navigate('/')} style={styles.brand}>
        <T style={[font.h2, { fontSize: 19, lineHeight: 24 }]}>vailo</T>
      </Pressable>
      <View style={{ gap: 4 }}>
        {item('Explore', 'globe', path === '/', () => router.navigate('/'))}
        {item('Feed', 'camera', path.startsWith('/feed'), () => router.navigate('/feed'))}
        {item('My treks', 'map', path.startsWith('/trips'), () => router.navigate('/trips'))}
        {item('Host', 'flag', path.startsWith('/create'), () => requireAuth(() => router.push('/create')))}
        {item('Messages', 'chat', path.startsWith('/inbox') || path.startsWith('/chat'), () => router.navigate('/inbox'))}
      </View>
      <View style={{ flex: 1 }} />
      {item(userId ? 'Profile' : 'Sign in', profile ? <Avatar person={profile} size={28} /> : 'user', path.startsWith('/profile'), () =>
        userId ? router.navigate('/profile') : router.push('/sign-in'),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: RAIL, paddingVertical: 10, paddingHorizontal: 6, borderRightWidth: 1 },
  brand: { height: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  item: { alignItems: 'center', justifyContent: 'center', gap: 3, height: 54, borderRadius: 12 },
});
