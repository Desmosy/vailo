import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { X } from '@/components/Icon';
import { Tap } from '@/components/Motion';
import { Button, ErrorNote, Field, Input, SectionTitle, T } from '@/components/ui';
import { uploadImage, useSetCompanyMedia } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { pickSquareImage } from '@/lib/pick';
import type { Company } from '@/lib/types';
import { radius, space, useTheme, useWide } from '@/theme';

const MAX_PHOTOS = 6;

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

/** Trek photos on the public company page. */
export function CompanyPhotos({ company }: { company: Pick<Company, 'name' | 'photos'> }) {
  const wide = useWide();
  if (!company.photos.length) return null;
  const side = wide ? 200 : '48%';
  return (
    <View style={{ gap: space[4] }}>
      <SectionTitle sub="From the company's treks.">Photos</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
        {company.photos.map((uri, i) => (
          <Image
            key={uri}
            source={{ uri }}
            style={{ width: side, aspectRatio: 1, borderRadius: radius.lg }}
            contentFit="cover"
            accessibilityLabel={`${company.name} trek photo ${i + 1}`}
          />
        ))}
      </View>
    </View>
  );
}

/** Managers add a logo, up to 6 trek photos and a social page, to show the company is real. */
export function CompanyMediaEditor({ company }: { company: Company }) {
  const t = useTheme();
  const { userId } = useAuth();
  const save = useSetCompanyMedia();
  const [uploading, setUploading] = useState<'logo' | 'photo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [social, setSocial] = useState(company.social_url ?? '');
  const [saved, setSaved] = useState(false);

  function store(next: { logo?: string | null; photos?: string[]; social?: string }) {
    setError(null);
    save.mutate({
      id: company.id,
      logo: next.logo !== undefined ? next.logo : company.logo_url,
      photos: next.photos ?? company.photos,
      social: next.social ?? company.social_url ?? '',
    });
  }

  async function upload(kind: 'logo' | 'photo') {
    if (!userId) return;
    setError(null);
    try {
      const img = await pickSquareImage();
      if (!img) return;
      setUploading(kind);
      const url = await uploadImage('covers', userId, img.uri, img.mime);
      if (kind === 'logo') store({ logo: url });
      else store({ photos: [...company.photos, url] });
    } catch (e) {
      setError(`Could not upload the photo. ${(e as Error).message}`);
    } finally {
      setUploading(null);
    }
  }

  return (
    <View style={{ gap: space[5] }}>
      <SectionTitle sub="Shown on your company page. A logo and real photos from your treks help people trust you.">Logo and photos</SectionTitle>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4], flexWrap: 'wrap' }}>
        <CompanyLogo company={company} size={72} />
        <Button
          variant="secondary"
          size="sm"
          label={company.logo_url ? 'Change logo' : 'Add a logo'}
          loading={uploading === 'logo'}
          onPress={() => upload('logo')}
        />
        {company.logo_url ? <Button variant="ghost" size="sm" label="Remove" onPress={() => store({ logo: null })} /> : null}
      </View>

      <View style={{ gap: space[3] }}>
        <T v="label">Trek photos ({company.photos.length} of {MAX_PHOTOS})</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
          {company.photos.map((uri, i) => (
            <View key={uri}>
              <Image source={{ uri }} style={{ width: 110, height: 110, borderRadius: radius.md }} contentFit="cover" accessibilityLabel={`Trek photo ${i + 1}`} />
              <Tap
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${i + 1}`}
                onPress={() => store({ photos: company.photos.filter((p) => p !== uri) })}
                style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
                <X size={14} color={t.text} />
              </Tap>
            </View>
          ))}
        </View>
        {company.photos.length < MAX_PHOTOS ? (
          <Button variant="secondary" size="sm" label="Add a photo" style={{ alignSelf: 'flex-start' }} loading={uploading === 'photo'} onPress={() => upload('photo')} />
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Field label="Facebook or Instagram page" hint="Optional. Where people can see more of your work.">
            <Input accessibilityLabel="Social page" value={social} onChangeText={setSocial} maxLength={200} autoCapitalize="none" placeholder="https://" />
          </Field>
        </View>
        <Button
          variant="secondary"
          label={saved ? 'Saved' : 'Save link'}
          disabled={social.trim() === (company.social_url ?? '')}
          onPress={() => {
            const s = social.trim();
            if (s && !/^https:\/\//.test(s)) return setError('Start the link with https://');
            setError(null);
            save.mutate(
              { id: company.id, logo: company.logo_url, photos: company.photos, social: s },
              { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); } },
            );
          }}
        />
      </View>
      <ErrorNote message={error ?? save.error?.message} />
    </View>
  );
}
