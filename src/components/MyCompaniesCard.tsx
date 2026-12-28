import { router } from 'expo-router';
import { View } from 'react-native';

import { CompanyName } from '@/components/CompanyName';
import { Button, Card, ErrorNote, T } from '@/components/ui';
import { useConfirmCompany, useEndCompanyGuide, useMyCompanies, useMyGuide, useMyGuideCompanies } from '@/lib/api';
import { space } from '@/theme';

/**
 * On the person's own profile: companies they run, and for a Guide, the companies
 * that added them, to confirm or say no to.
 */
export function MyCompaniesCard({ userId }: { userId: string }) {
  const mine = useMyCompanies(userId);
  const guide = useMyGuide(userId);
  const ofGuide = useMyGuideCompanies(guide.data?.id ?? null);
  const confirm = useConfirmCompany();
  const end = useEndCompanyGuide();
  const companies = mine.data ?? [];
  const links = (ofGuide.data ?? []).filter((l) => l.company && !l.company.removed_at);
  const waiting = links.filter((l) => !l.confirmed_at);
  const confirmed = links.filter((l) => l.confirmed_at);

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <T v="h3">Trekking companies</T>
      {waiting.map((l) => (
        <View key={l.company_id} style={{ gap: space[2] }}>
          <CompanyName company={l.company!} prefix="Added you as a guide:" />
          <T v="small" tone="text2">Confirm if you work with them. They can then offer you to treks. You can still freelance.</T>
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button size="sm" label="Confirm" loading={confirm.isPending} onPress={() => confirm.mutate(l.company_id)} />
            <Button size="sm" variant="ghost" label="I don't work with them" loading={end.isPending}
              onPress={() => end.mutate({ companyId: l.company_id, guideId: l.guide_id })} />
          </View>
        </View>
      ))}
      {confirmed.map((l) => (
        <View key={l.company_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
          <CompanyName company={l.company!} prefix="You guide with" />
          <Button size="sm" variant="ghost" label="Leave" loading={end.isPending}
            onPress={() => end.mutate({ companyId: l.company_id, guideId: l.guide_id })} />
        </View>
      ))}
      {companies.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
          <CompanyName company={c} prefix="You manage" />
          <Button size="sm" variant="secondary" label="Open dashboard" onPress={() => router.push(`/company/${c.id}`)} />
        </View>
      ))}
      {!companies.length && !links.length ? (
        <T v="small" tone="text2">Run a trekking company? Post your treks and offer your guides and porters to treks on Synoh.</T>
      ) : null}
      {!companies.length ? (
        <Button size="sm" variant="secondary" label="Add your company" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/company/new')} />
      ) : null}
      <ErrorNote message={confirm.error?.message ?? end.error?.message} />
    </Card>
  );
}
