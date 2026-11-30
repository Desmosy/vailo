import type { ReactNode } from 'react';
import { View } from 'react-native';

import { EXPERIENCE } from '@/lib/catalog';
import { countryName, flag } from '@/lib/countries';
import type { Profile } from '@/lib/types';
import { space } from '@/theme';

import { Avatar, Badge, T } from './ui';

export function ProfileHeader({ person, avatar, actions }: { person: Profile; avatar?: ReactNode; actions?: ReactNode }) {
  const joined = new Date(person.created_at).getFullYear();
  return (
    <View style={{ gap: space[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
        {avatar ?? <Avatar person={person} size={88} />}
        <View style={{ flex: 1, gap: 4 }}>
          <T v="h1" accessibilityRole="header">
            {person.name || 'New trekker'}
          </T>
          <T v="small" tone="text2">
            {[person.country ? `${flag(person.country)} ${countryName(person.country)}` : null, `On Vailo since ${joined}`]
              .filter(Boolean)
              .join(' · ')}
          </T>
          <Badge label={EXPERIENCE[person.experience]} tone="neutral" />
        </View>
      </View>
      {person.bio ? <T>{person.bio}</T> : null}
      {actions ? <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>{actions}</View> : null}
    </View>
  );
}
