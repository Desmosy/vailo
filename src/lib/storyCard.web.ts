/**
 * A Story Card fetched and ready to share (web). Phones' browsers can hand an
 * image to Instagram or Facebook through the Web Share API; elsewhere the card
 * is saved so it can be posted from a phone.
 */
export type ReadyCard = { blob: Blob; name: string };

export async function prepareCard(url: string, name: string): Promise<ReadyCard> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not make the card. Try again.');
  return { blob: await res.blob(), name: `${name}.png` };
}

export async function shareCard(card: ReadyCard, title: string): Promise<'shared' | 'saved'> {
  const file = new File([card.blob], card.name, { type: 'image/png' });
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      // Closing the share sheet isn't an error.
      if ((e as Error).name === 'AbortError') return 'shared';
      throw e;
    }
  }
  const href = URL.createObjectURL(card.blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = card.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return 'saved';
}

/** The trek's link is copied when the card is shared, for a Link sticker in the story. */
export const stickerHint = 'We copy the link too: add a Link sticker in your story and paste it.';

export const cardHint =
  typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
    ? `Pick Instagram, then add it to your story. ${stickerHint}`
    : 'On a computer we save the card, so you can post it from your phone. We copy the link too, for a Link sticker.';
