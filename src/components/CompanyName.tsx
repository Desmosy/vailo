import { Link } from 'expo-router';
import { View } from 'react-native';

import { T, VerifiedTick } from '@/components/ui';
import type { CompanyRef } from '@/lib/types';
import { space } from '@/theme';

/** A company's name, linking to its page, with the tick once Staff checked its registration. */
export function CompanyName({ company, prefix, v = 'body', tone = 'text' }: {
  company: CompanyRef;
  prefix?: string;
  v?: 'body' | 'small' | 'h3';
  tone?: 'text' | 'text2';
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1], flexWrap: 'wrap' }}>
      {prefix ? <T v={v} tone="text2">{prefix}</T> : null}
      <Link href={`/c/${company.slug}`}>
        <T v={v} tone={tone} style={{ textDecorationLine: 'underline' }}>{company.name}</T>
      </Link>
      {company.verified_at ? <VerifiedTick size={v === 'h3' ? 16 : 14} what="this company's registration" /> : null}
    </View>
  );
}
