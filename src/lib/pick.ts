import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/** Longest side of an uploaded photo, in pixels. Big enough for a full-width poster. */
const MAX_SIDE = 1600;

/**
 * Open the photo library and return a square, resized JPEG, or null if cancelled.
 *
 * In a browser the picker ignores its own crop and quality settings and hands
 * back the original file: from a phone that is often a 3 to 8 MB HEIC, which
 * storage refuses. So every picked photo is cropped, shrunk and re-saved here.
 */
export async function pickSquareImage() {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];

  // Shrink first, then crop: a browser draws each step on a canvas, and phone
  // browsers (iOS Safari above all) refuse canvases as big as a full-size photo.
  const ctx = ImageManipulator.manipulate(a.uri);
  let w = a.width;
  let h = a.height;
  const short = Math.min(w, h);
  if (short > MAX_SIDE) {
    const k = MAX_SIDE / short;
    w = Math.round(w * k);
    h = Math.round(h * k);
    ctx.resize({ width: w, height: h });
  }
  const side = Math.min(w, h);
  if (side > 0 && w !== h) {
    ctx.crop({ originX: Math.floor((w - side) / 2), originY: Math.floor((h - side) / 2), width: side, height: side });
  }
  try {
    const image = await ctx.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    return { uri: saved.uri, mime: 'image/jpeg' };
  } catch {
    // Could not shrink it here: send the original, and let the upload say if it is too big.
    return { uri: a.uri, mime: a.mimeType ?? 'image/jpeg' };
  }
}
