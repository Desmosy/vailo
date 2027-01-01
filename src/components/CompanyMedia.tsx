import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { FieldWithButton } from '@/components/FieldWithButton';
import { Button, ErrorNote, Input, SectionTitle, T } from '@/components/ui';
import { uploadImage, useSetCompanyMedia, useSetCompanyPicture } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { pickSquareImage } from '@/lib/pick';
import type { Company } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/** The company's logo, or its first letter on a plain tile when it has none. */
export function CompanyLogo({ company, size = 56 }: { company: Pick<Company, 'name' | 'logo_url'>; size?: number }) {
  const t = useTheme();
  const box = { width: size, height: size, borderRadius: radius.md, borderWidth: 1, borderColor: t.border };
  if (company.logo_url) {
    return <Image source={{ uri: company.logo_url }} style={box} contentFit="cover" accessibilityLabel={`${company.name} logo`} />;
  }
  return (
    <View style={[box, { backgroundColor: t.pill, alignItems: 'center', justifyContent: 'center' }]}>
      <T v="h2" style={{ fontSize: size * 0.42, lineHeight: size * 0.5 }}>{company.name.trim().charAt(0).toUpperCase()}</T>
    </View>
  );
}

/** The company's profile picture: square, or as a wide banner (the middle of the photo) on a phone. */
export function CompanyPicture({ company, banner = false }: { company: Pick<Company, 'name' | 'picture_url'>; banner?: boolean }) {
  if (!company.picture_url) return null;
  return (
    <Image
      source={{ uri: company.picture_url }}
      style={{ width: '100%', aspectRatio: banner ? 16 / 9 : 1, borderRadius: radius.lg }}
      contentFit="cover"
      accessibilityLabel={`${company.name}`}
    />
  );
}

/** Managers add a logo, a profile picture and a social page, to show the company is real. */
export function CompanyMediaEditor({ company }: { company: Company }) {
  const { userId } = useAuth();
  const save = useSetCompanyMedia();
  const setPicture = useSetCompanyPicture();
  const [uploading, setUploading] = useState<'logo' | 'picture' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [social, setSocial] = useState(company.social_url ?? '');
  const [saved, setSaved] = useState(false);

  function store(logo: string | null, after?: () => void) {
    const s = social.trim();
    if (s && !/^https:\/\//.test(s)) return setError('Start the link with https://');
    setError(null);
    save.mutate({ id: company.id, logo, gallery: company.gallery, social: s }, { onSuccess: after });
  }

  async function upload(kind: 'logo' | 'picture') {
    if (!userId) return;
    setError(null);
    try {
      const img = await pickSquareImage();
      if (!img) return;
      setUploading(kind);
      const url = await uploadImage('covers', userId, img.uri, img.mime);
      if (kind === 'logo') store(url);
      else setPicture.mutate({ id: company.id, url });
    } catch (e) {
      setError(`Could not upload the photo. ${(e as Error).message}`);
    } finally {
      setUploading(null);
    }
  }

  return (
    <View style={{ gap: space[5] }}>
      <SectionTitle sub="Shown on your company page. A logo and a real photo of your office, team or treks help people trust you.">
        Logo and picture
      </SectionTitle>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4], flexWrap: 'wrap' }}>
        <CompanyLogo company={company} size={72} />
        <Button
          variant="secondary"
          size="sm"
          label={company.logo_url ? 'Change logo' : 'Add a logo'}
          loading={uploading === 'logo'}
          onPress={() => upload('logo')}
        />
        {company.logo_url ? <Button variant="ghost" size="sm" label="Remove" onPress={() => store(null)} /> : null}
      </View>

      <View style={{ gap: space[3] }}>
        <T v="label">Profile picture</T>
        <T v="small" tone="text2">The big photo at the top of your page, above your reviews. Your office, your team or a trek.</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4], flexWrap: 'wrap' }}>
          {company.picture_url ? (
            <Image source={{ uri: company.picture_url }} style={{ width: 120, height: 120, borderRadius: radius.md }} contentFit="cover" accessibilityLabel="Profile picture" />
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            label={company.picture_url ? 'Change picture' : 'Add a profile picture'}
            loading={uploading === 'picture' || setPicture.isPending}
            onPress={() => upload('picture')}
          />
          {company.picture_url ? <Button variant="ghost" size="sm" label="Remove" onPress={() => setPicture.mutate({ id: company.id, url: null })} /> : null}
        </View>
      </View>

      <FieldWithButton
        label="Facebook or Instagram page"
        hint="Optional. Where people can see more of your work."
        input={<Input accessibilityLabel="Social page" value={social} onChangeText={setSocial} maxLength={200} autoCapitalize="none" placeholder="https://" />}
        button={
          <Button
            variant="secondary"
            label={saved ? 'Saved' : 'Save link'}
            disabled={social.trim() === (company.social_url ?? '')}
            loading={save.isPending && !uploading}
            onPress={() => store(company.logo_url, () => { setSaved(true); setTimeout(() => setSaved(false), 2000); })}
          />
        }
      />
      <ErrorNote message={error ?? save.error?.message ?? setPicture.error?.message} />
    </View>
  );
}
