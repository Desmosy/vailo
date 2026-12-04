import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { T } from '@/components/ui';
import type { GuideSlug } from '@/lib/guides';

/** "Why this matters →": a short message's link to the guide that explains it. */
export function GuideLink({ to, label = 'Why this matters', tone = 'text2' }: { to: GuideSlug; label?: string; tone?: 'text2' | 'red' | 'amber' | 'green' }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(`/guides/${to}`)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
      <T v="small" tone={tone} style={{ textDecorationLine: 'underline' }}>
        {label} →
      </T>
    </Pressable>
  );
}
