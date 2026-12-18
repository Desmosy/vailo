import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * A Story Card downloaded and ready to hand to the share sheet (phones). The
 * web version is storyCard.web.ts. Instagram and Facebook stories open from
 * the share sheet: pick the app, then its story option. Opening their story
 * editors directly needs a Meta App ID and a development build (slice 10 plan).
 */
export type ReadyCard = { uri: string };

export async function prepareCard(url: string, name: string): Promise<ReadyCard> {
  const file = new File(Paths.cache, `${name}.png`);
  if (file.exists) file.delete();
  const out = await File.downloadFileAsync(url, file);
  return { uri: out.uri };
}

/** Opens the share sheet with the card. */
export async function shareCard(card: ReadyCard, title: string): Promise<'shared' | 'saved'> {
  await Sharing.shareAsync(card.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: title });
  return 'shared';
}

/** The trek's link is copied when the card is shared, for a Link sticker in the story. */
export const stickerHint = 'We copy the link too: add a Link sticker in your story and paste it.';

export const cardHint = `Pick Instagram, then add it to your story. ${stickerHint}`;
