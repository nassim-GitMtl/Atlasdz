import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export type PhotoSource = 'camera' | 'library';

/** A new product proposal carries 1 or 2 photos, each under 2 megapixels (1400 × 1400). */
export const MAX_PROPOSAL_PHOTOS = 2;
export const PROPOSAL_PHOTO_SIDE = 1400;

/**
 * Takes or chooses a product photo, cropped square and resized to at most `maxSide` px (JPEG;
 * 1400 px keeps a proposal photo under 2 megapixels). The API re-encodes it again and strips
 * metadata. Returns the local file, 'denied', or null.
 */
export async function pickPhoto(
  source: PhotoSource,
  maxSide = 1600,
): Promise<string | 'denied' | null> {
  // The system photo picker needs no permission; the camera does.
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    return 'denied';
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width > maxSide) context.resize({ width: maxSide });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
  return saved.uri;
}

/** The photo file's bytes for the upload request. */
export async function photoBytes(uri: string): Promise<Blob> {
  return (await fetch(uri)).blob();
}
