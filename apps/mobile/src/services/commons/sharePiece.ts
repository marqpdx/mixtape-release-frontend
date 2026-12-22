import { config } from '../../config/env';
import { Platform, Share } from 'react-native';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import Clipboard from '@react-native-clipboard/clipboard';

// Android may resolve when a target is chosen, before it reads the file. Keep
// at most one processed sharing copy until the next foreground share action.
let pendingAndroidPhoto: string | null = null;

export function shopfrontLink(slug: string): string {
  if (!config.commonsShopfrontBaseUrl) throw new Error('The public Shopfront sharing link is not configured yet.');
  const base = new URL(config.commonsShopfrontBaseUrl);
  const developmentHttp = typeof __DEV__ !== 'undefined' && __DEV__ && base.protocol === 'http:';
  if ((base.protocol !== 'https:' && !developmentHttp) || base.username || base.password || base.search || base.hash) throw new Error('The public Shopfront sharing link must be a plain HTTPS address. HTTP is allowed only in development builds.');
  return `${base.href.replace(/\/$/, '')}/${encodeURIComponent(slug)}`;
}
export async function sharePlacedPhoto(photoUrl: string, slug: string): Promise<'closed' | 'dismissed'> {
  const link = shopfrontLink(slug);
  if (!FileSystem.cacheDirectory) throw new Error('Photo sharing is unavailable on this device.');
  if (pendingAndroidPhoto) {
    await FileSystem.deleteAsync(pendingAndroidPhoto, { idempotent: true }).catch(() => {});
    pendingAndroidPhoto = null;
  }
  let handedToAndroid = false;
  const target = `${FileSystem.cacheDirectory}commons-share-${Date.now()}.jpg`;
  try {
    const file = await FileSystem.downloadAsync(photoUrl, target);
    if (file.status !== 200) throw new Error('The photo could not be downloaded. Please try again.');
    if (Platform.OS === 'ios') {
      const result = await Share.share({ url: file.uri, message: link });
      return result.action === Share.dismissedAction ? 'dismissed' : 'closed';
    }
    if (!(await Sharing.isAvailableAsync())) throw new Error('The share sheet is unavailable on this device.');
    Clipboard.setString(link);
    await Sharing.shareAsync(file.uri, { mimeType: 'image/jpeg', dialogTitle: 'Share piece photo', UTI: 'public.jpeg' });
    handedToAndroid = true;
    pendingAndroidPhoto = target;
    return 'closed';
  } finally {
    if (!handedToAndroid) await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
  }
}
export const copyShopfrontLink = (slug: string): void => Clipboard.setString(shopfrontLink(slug));
