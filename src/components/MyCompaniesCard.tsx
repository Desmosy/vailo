import { router } from 'expo-router';
import { View } from 'react-native';

import { CompanyName } from '@/components/CompanyName';
import { Button, Card, ErrorNote, T } from '@/components/ui';
import { useConfirmCompany, useEndCompanyGuide, useMyCompanies, useMyGuide, useMyGuideCompanies } from '@/lib/api';
import { space } from '@/theme';

/**
 * On a Guide's page: the companies that added them, to confirm or say no to,
 * and the ones they guide with. Nothing when no company has added them.
 */
export function GuideCompanies({ userId }: { userId: string }) {
  const guide = useMyGuide(userId);
  const ofGuide = useMyGuideCompanies(guide.data?.id ?? null);
  const confirm = useConfirmCompany();
  const end = useEndCompanyGuide();
  const links = (ofGuide.data ?? []).filter((l) => l.company && !l.company.removed_at);
  const waiting = links.filter((l) => !l.confirmed_at);
  const confirmed = links.filter((l) => l.confirmed_at);
  if (!links.length) return null;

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
      <ErrorNote message={confirm.error?.message ?? end.error?.message} />
    </Card>
  );
}

/**
 * Where a Guide or a company manager gets back to their page: "Guide dashboard"
 * and one entry per company they manage. Empty for everyone else.
 */
export function useWorkLinks(userId: string | null): { label: string; path: string }[] {
  const guide = useMyGuide(userId);
  const companies = useMyCompanies(userId);
  const list = companies.data ?? [];
  return [
    ...(guide.data ? [{ label: 'Guide dashboard', path: '/guide' }] : []),
    ...list.map((c) => ({ label: list.length === 1 ? 'My company' : c.name, path: `/company/${c.id}` })),
  ];
}

/** The same links as buttons, for the profile on a phone, where there is no account menu. */
export function WorkLinks({ userId }: { userId: string }) {
  const links = useWorkLinks(userId);
  if (!links.length) return null;
  return (
    <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
      {links.map((l) => (
        <Button key={l.path} size="sm" variant="secondary" label={l.label} onPress={() => router.push(l.path as never)} />
      ))}
    </View>
  );
}
