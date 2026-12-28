import { View } from 'react-native';

import { Avatar, Badge, Card, Chip, SectionTitle, T } from '@/components/ui';
import { useCompanyReviews } from '@/lib/api';
import { monthShort, parseDay } from '@/lib/format';
import { space } from '@/theme';

/** Reviews from people who went on treks the company worked on. */
export function CompanyReviewList({ companyId }: { companyId: string }) {
  const reviews = useCompanyReviews(companyId);
  const list = reviews.data ?? [];
  const yes = list.filter((r) => r.would_again).length;
  return (
    <View style={{ gap: space[4] }}>
      <SectionTitle sub={list.length ? `${yes} of ${list.length} would use them again.` : 'From people who went on treks this company worked on.'}>
        Reviews
      </SectionTitle>
      {!reviews.isLoading && !list.length ? <T tone="text2">No reviews yet.</T> : null}
      {list.map((r) => (
        <Card key={r.id} style={{ padding: space[5], gap: space[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], flexWrap: 'wrap' }}>
            <Avatar person={{ id: String(r.id), name: r.first_name, avatar_url: r.avatar_url }} size={32} />
            <View style={{ flex: 1 }}>
              <T v="strong">{r.first_name}</T>
              <T v="small" tone="text2">{r.trek_title} · {monthShort(r.trek_end)} {parseDay(r.trek_end).getFullYear()}</T>
            </View>
            <Badge label={r.would_again ? 'Would use again' : 'Would not use again'} tone={r.would_again ? 'green' : 'neutral'} />
          </View>
          {r.tags.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
              {r.tags.map((tag) => <Chip key={tag} label={tag} />)}
            </View>
          ) : null}
          {r.body ? <T>{r.body}</T> : null}
        </Card>
      ))}
    </View>
  );
}
