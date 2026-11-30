import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useHostCancellations } from '@/lib/api';
import { EXPERIENCE, FITNESS } from '@/lib/catalog';
import { useRecordLine } from './Record';
import { countryName, flag } from '@/lib/countries';
import type { Profile } from '@/lib/types';
import { space } from '@/theme';

import { Avatar, Badge, T } from './ui';

export function ProfileHeader({ person, avatar, actions }: { person: Profile; avatar?: ReactNode; actions?: ReactNode }) {
  const joined = new Date(person.created_at).getFullYear();
  const cancelled = useHostCancellations(person.id).data ?? 0;
  const record = useRecordLine({ userId: person.id });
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
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[1] }}>
            <Badge label={EXPERIENCE[person.experience]} tone="neutral" />
            {person.fitness ? <Badge label={FITNESS[person.fitness]} tone="neutral" /> : null}
            {person.phone_verified_at && person.id_verified_at ? <Badge label="Verified" tone="green" /> : null}
          </View>
          <T v="micro" tone="text3">
            {[
              person.multiday_treks === 1 ? '1 multi-day trek' : `${person.multiday_treks} multi-day treks`,
              person.max_altitude_m ? `highest ${person.max_altitude_m.toLocaleString('en-US')} m` : null,
              cancelled ? (cancelled === 1 ? 'cancelled 1 trek as host' : `cancelled ${cancelled} treks as host`) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </T>
        </View>
      </View>
      {record ? (
        <T v="small" tone="text2">
          {record}
        </T>
      ) : null}
      {person.bio ? <T>{person.bio}</T> : null}
      {actions ? <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>{actions}</View> : null}
    </View>
  );
}
