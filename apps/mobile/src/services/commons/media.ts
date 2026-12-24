import { config } from '../../config/env';
import type { MakerLeaf, Shopfront } from './types';

/** Native Image and downloadAsync need absolute URLs; local media paths use the API origin. */
export function mediaUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, config.apiUrl.replace(/\/$/, '') + '/');
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function normalizeLeaf<T extends MakerLeaf>(leaf: T): T {
  return { ...leaf, image_file: mediaUrl(leaf.image_file), images: leaf.images?.map(image => ({
    ...image, image_url: mediaUrl(image.image_url), thumbnail_url: mediaUrl(image.thumbnail_url),
  })) };
}
export function normalizeShopfront(data: Shopfront): Shopfront {
  return { ...data, header: { ...data.header, banner_url: mediaUrl(data.header.banner_url) },
    placements: data.placements.map(row => ({ ...row, leaf: normalizeLeaf(row.leaf) })) };
}
