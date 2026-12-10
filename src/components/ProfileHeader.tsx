import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useFollowCounts, useHostCancellations } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { EXPERIENCE, FITNESS } from '@/lib/catalog';
import { useRecordLine } from './Record';
import { countryName, flag } from '@/lib/countries';
import type { Profile } from '@/lib/types';
import { space } from '@/theme';

import { Avatar, Badge, T, VerifiedTick } from './ui';

export function ProfileHeader({ person, avatar, actions }: { person: Profile; avatar?: ReactNode; actions?: ReactNode }) {
  const joined = new Date(person.created_at).getFullYear();
  const cancelled = useHostCancellations(person.id).data ?? 0;
  const record = useRecordLine({ userId: person.id });
  const { userId } = useAuth();
  const follows = useFollowCounts(person.id, !!userId).data;
  return (
    <View style={{ alignItems: 'center', gap: space[4] }}>
      {avatar ?? <Avatar person={person} size={112} />}
      <View style={{ alignItems: 'center', gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <T v="h1" accessibilityRole="header" style={{ textAlign: 'center', flexShrink: 1 }}>
            {person.name || 'New trekker'}
          </T>
          {person.id_verified_at ? <VerifiedTick size={20} /> : null}
        </View>
        <T v="small" tone="text2" style={{ textAlign: 'center' }}>
          {[person.country ? `${flag(person.country)} ${countryName(person.country)}` : null, `Joined ${joined}`].filter(Boolean).join(' · ')}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[1], marginTop: 2 }}>
          <Badge label={EXPERIENCE[person.experience]} tone="neutral" />
          {person.fitness ? <Badge label={FITNESS[person.fitness]} tone="neutral" /> : null}
        </View>
        <T v="micro" tone="text3" style={{ textAlign: 'center' }}>
          {[
            person.multiday_treks === 1 ? '1 multi-day trek' : `${person.multiday_treks} multi-day treks`,
            person.max_altitude_m ? `highest ${person.max_altitude_m.toLocaleString('en-US')} m` : null,
            cancelled ? (cancelled === 1 ? 'cancelled 1 trek as host' : `cancelled ${cancelled} treks as host`) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </T>
      </View>
      {record ? (
        <T v="small" tone="text2" style={{ textAlign: 'center' }}>
          {record}
        </T>
      ) : null}
      {follows ? (
        <T v="small" tone="text2" style={{ textAlign: 'center' }}>
          <T v="strong">{follows.followers}</T> {follows.followers === 1 ? 'follower' : 'followers'} · <T v="strong">{follows.following}</T> following
        </T>
      ) : null}
      {person.bio ? <T style={{ textAlign: 'center', maxWidth: 520 }}>{person.bio}</T> : null}
      {actions ? <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap', justifyContent: 'center' }}>{actions}</View> : null}
    </View>
  );
}
