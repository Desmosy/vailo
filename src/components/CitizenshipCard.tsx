import * as ImagePicker from 'expo-image-picker';
import { View } from 'react-native';

import { Button, Card, ErrorNote, T } from '@/components/ui';
import { useMyIdReview, useMyPrivate, useSubmitIdCard } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

/**
 * For Locals: send a photo of a Nepali citizenship card for our team to check
 * by hand. Only the team can see it, and it is deleted as soon as they decide.
 */
export function CitizenshipCard() {
  const { userId, profile } = useAuth();
  const mine = useMyPrivate(userId);
  const review = useMyIdReview(userId);
  const submit = useSubmitIdCard(userId);

  if (!userId || !profile || mine.data?.is_local !== true) return null;
  const last = review.data;

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    submit.mutate({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
  }

  let body: string;
  if (profile.id_verified_at) body = 'Your ID is verified. We deleted the photo and keep only that you are verified.';
  else if (last?.status === 'pending') body = 'We are checking your card. It usually takes a day. You will get a notification.';
  else if (last?.status === 'rejected') body = `We could not verify your last card${last.note ? `: ${last.note}` : '.'} You can send a new photo.`;
  else body = 'Take a clear photo of the front of your Nepali citizenship card. Only our team can see it, and it is deleted as soon as we have checked it.';

  const canSend = !profile.id_verified_at && last?.status !== 'pending';
  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <T v="h3">Your citizenship card</T>
      <T v="small" tone="text2">
        {body}
      </T>
      {canSend ? (
        <View>
          <Button label="Send a photo of my card" size="sm" style={{ alignSelf: 'flex-start' }} loading={submit.isPending} onPress={pick} />
        </View>
      ) : null}
      <ErrorNote message={submit.error?.message} />
    </Card>
  );
}
