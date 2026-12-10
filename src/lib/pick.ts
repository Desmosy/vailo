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

  const side = Math.min(a.width, a.height);
  const ctx = ImageManipulator.manipulate(a.uri);
  if (side > 0 && a.width !== a.height) {
    ctx.crop({ originX: Math.round((a.width - side) / 2), originY: Math.round((a.height - side) / 2), width: side, height: side });
  }
  if (side > MAX_SIDE) ctx.resize({ width: MAX_SIDE, height: MAX_SIDE });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return { uri: saved.uri, mime: 'image/jpeg' };
}
