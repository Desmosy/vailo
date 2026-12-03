import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TABS, TabButton, tabBarStyle } from '@/components/TabBar';
import { useUnreadCount } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme, useWide } from '@/theme';

export default function TabsLayout() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const unread = useUnreadCount(userId);

  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      {/* Wide screens use the links in the top bar, so the tab bar is hidden there. */}
      <TabList style={StyleSheet.flatten([...tabBarStyle(t, insets.bottom), wide && { display: 'none' }])}>
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href as never} asChild>
            <TabButton icon={tab.icon} label={tab.label} t={t} badge={tab.unread ? unread : undefined} />
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}
