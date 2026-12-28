import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { X } from '@/components/Icon';
import { Tap } from '@/components/Motion';
import { Button, ErrorNote, Field, Input, SectionTitle, T } from '@/components/ui';
import { uploadImage, useSetCompanyMedia } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { pickSquareImage } from '@/lib/pick';
import type { Company, GalleryPhoto } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

const MAX_PHOTOS = 8;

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

/**
 * The company's own photos, with captions: office, team, treks, reviews.
 * On a wide screen it sits in the right-hand column of the company page.
 */
export function CompanyGallery({ company }: { company: Pick<Company, 'name' | 'gallery'> }) {
  if (!company.gallery.length) return null;
  return (
    <View style={{ gap: space[3] }}>
      <SectionTitle sub="Posted by the company.">From the company</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
        {company.gallery.map((p, i) => (
          <View key={p.url} style={{ width: i === 0 ? '100%' : '47%', gap: space[1] }}>
            <Image
              source={{ uri: p.url }}
              style={{ width: '100%', aspectRatio: 1, borderRadius: radius.lg }}
              contentFit="cover"
              accessibilityLabel={p.caption || `${company.name} photo ${i + 1}`}
            />
            {p.caption ? <T v="small" tone="text2">{p.caption}</T> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Managers add a logo, up to 8 captioned photos and a social page, to show the company is real. */
export function CompanyMediaEditor({ company }: { company: Company }) {
  const t = useTheme();
  const { userId } = useAuth();
  const save = useSetCompanyMedia();
  const [uploading, setUploading] = useState<'logo' | 'photo' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GalleryPhoto[]>(company.gallery);
  const [social, setSocial] = useState(company.social_url ?? '');
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(gallery) !== JSON.stringify(company.gallery) || social.trim() !== (company.social_url ?? '');

  function store(next: { logo?: string | null; gallery?: GalleryPhoto[] }, after?: () => void) {
    const s = social.trim();
    if (s && !/^https:\/\//.test(s)) return setError('Start the social page link with https://');
    setError(null);
    save.mutate(
      { id: company.id, logo: next.logo !== undefined ? next.logo : company.logo_url, gallery: next.gallery ?? gallery, social: s },
      { onSuccess: after },
    );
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
      else {
        const next = [...gallery, { url, caption: '' }];
        setGallery(next);
        store({ gallery: next });
      }
    } catch (e) {
      setError(`Could not upload the photo. ${(e as Error).message}`);
    } finally {
      setUploading(null);
    }
  }

  return (
    <View style={{ gap: space[5] }}>
      <SectionTitle sub="Shown on your company page. Real photos of your office, team and treks, and reviews you've had, help people trust you.">
        Logo and photos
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
        {company.logo_url ? <Button variant="ghost" size="sm" label="Remove" onPress={() => store({ logo: null })} /> : null}
      </View>

      <View style={{ gap: space[3] }}>
        <T v="label">Photos ({gallery.length} of {MAX_PHOTOS})</T>
        {gallery.map((p, i) => (
          <View key={p.url} style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
            <Image source={{ uri: p.url }} style={{ width: 84, height: 84, borderRadius: radius.md }} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} />
            <View style={{ flex: 1 }}>
              <Input
                accessibilityLabel={`Caption for photo ${i + 1}`}
                value={p.caption}
                onChangeText={(caption) => setGallery((g) => g.map((x) => (x.url === p.url ? { ...x, caption } : x)))}
                maxLength={120}
                placeholder="Our office in Thamel"
              />
            </View>
            <Tap
              accessibilityRole="button"
              accessibilityLabel={`Remove photo ${i + 1}`}
              onPress={() => {
                const next = gallery.filter((x) => x.url !== p.url);
                setGallery(next);
                store({ gallery: next });
              }}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.pill, alignItems: 'center', justifyContent: 'center' }}>
              <X size={14} color={t.text} />
            </Tap>
          </View>
        ))}
        {gallery.length < MAX_PHOTOS ? (
          <Button variant="secondary" size="sm" label="Add a photo" style={{ alignSelf: 'flex-start' }} loading={uploading === 'photo'} onPress={() => upload('photo')} />
        ) : null}
      </View>

      <Field label="Facebook or Instagram page" hint="Optional. Where people can see more of your work.">
        <Input accessibilityLabel="Social page" value={social} onChangeText={setSocial} maxLength={200} autoCapitalize="none" placeholder="https://" />
      </Field>
      <ErrorNote message={error ?? save.error?.message} />
      <Button
        label={saved ? 'Saved' : 'Save photos and link'}
        style={{ alignSelf: 'flex-start' }}
        disabled={!dirty}
        loading={save.isPending && !uploading}
        onPress={() => store({}, () => { setSaved(true); setTimeout(() => setSaved(false), 2000); })}
      />
    </View>
  );
}
