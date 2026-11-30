import * as ImagePicker from 'expo-image-picker';

/** Open the photo library and return a square-cropped image, or null if cancelled. */
export async function pickSquareImage() {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, mime: a.mimeType ?? 'image/jpeg' };
}
