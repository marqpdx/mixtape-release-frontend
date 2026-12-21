import * as ImagePicker from 'expo-image-picker';
import * as Manipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import type { PreparedPhoto } from './types';

const fit = (width: number, height: number, edge: number) => width >= height
  ? { width: Math.min(width, edge) } : { height: Math.min(height, edge) };

/** Only remove files in our app cache. Never remove originals from the photo library. */
async function discardCached(uri: string): Promise<void> {
  if (FileSystem.cacheDirectory && uri.startsWith(FileSystem.cacheDirectory)) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}
export async function discardPhoto(photo: PreparedPhoto): Promise<void> {
  await discardCached(photo.uri);
  await discardCached(photo.thumbnailUri);
}

export async function preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<PreparedPhoto> {
  let main: Manipulator.ImageResult | undefined;
  try {
    if (!(asset.width > 0 && asset.height > 0)) throw new Error('The photo dimensions could not be read.');
    // Native decoding converts HEIC to JPEG; no original bytes are sent to the API.
    main = await Manipulator.manipulateAsync(asset.uri, [{ resize: fit(asset.width, asset.height, 2048) }], {
      compress: 0.85, format: Manipulator.SaveFormat.JPEG,
    });
    const thumb = await Manipulator.manipulateAsync(main.uri, [{ resize: fit(main.width, main.height, 400) }], {
      compress: 0.8, format: Manipulator.SaveFormat.JPEG,
    });
    return { uri: main.uri, thumbnailUri: thumb.uri, width: main.width, height: main.height };
  } catch {
    if (main) await discardCached(main.uri);
    throw new Error('This photo could not be converted to JPEG. Please choose another photo.');
  } finally {
    await discardCached(asset.uri);
  }
}
export async function pickPiecePhoto(source: 'camera' | 'library'): Promise<PreparedPhoto | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Camera access is needed to take a photo. You can choose a photo instead.');
  }
  // The system library picker grants access only to the selected photo.
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1, exif: false };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  return preparePhoto(result.assets[0]);
}
