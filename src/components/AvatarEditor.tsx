import { useState } from 'react';
import { View } from 'react-native';

import { Camera } from '@/components/Icon';
import { Tap } from '@/components/Motion';
import { Avatar, ErrorNote } from '@/components/ui';
import { uploadImage, useUpdateProfile } from '@/lib/api';
import { pickSquareImage } from '@/lib/pick';
import type { Profile } from '@/lib/types';
import { useTheme } from '@/theme';

/** Your own profile photo: press it to pick a new one. */
export function AvatarEditor({ profile, size = 88 }: { profile: Profile; size?: number }) {
  const t = useTheme();
  const update = useUpdateProfile(profile.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const badge = Math.round(size * 0.3);

  async function change() {
    setError(null);
    try {
      const img = await pickSquareImage();
      if (!img) return;
      setBusy(true);
      const url = await uploadImage('avatars', profile.id, img.uri, img.mime);
      await update.mutateAsync({ avatar_url: url });
    } catch (e) {
      setError((e as Error).message || 'That photo did not upload. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Tap accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={change} disabled={busy}>
        <View style={{ opacity: busy ? 0.5 : 1 }}>
          <Avatar person={profile} size={size} />
        </View>
        <View
          style={{
            position: 'absolute',
            right: -2,
            bottom: -2,
            width: badge,
            height: badge,
            borderRadius: badge / 2,
            backgroundColor: t.card,
            borderWidth: 1,
            borderColor: t.borderStrong,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Camera size={Math.round(badge * 0.52)} color={t.text} />
        </View>
      </Tap>
      <ErrorNote message={error} />
    </View>
  );
}
