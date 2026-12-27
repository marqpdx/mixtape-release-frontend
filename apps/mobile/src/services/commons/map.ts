import { config } from '../../config/env';
import type { PublicGroupDetail } from '@mixtape/api/clients/public/publicApi';
import { fetchShopfront, makerError } from './commonsApi';
import { publicCommonsGet } from './publicApi';
import { mediaUrl } from './media';
import type { PublicShop } from './types';

export interface MapPoint { latitude: number; longitude: number }
interface EntryBase { id: string; title: string; summary: string; image: string | null; point: MapPoint }
export type CommonsMapEntry =
  | (EntryBase & { kind: 'shop'; shop: PublicShop; address: string | null })
  | (EntryBase & { kind: 'group'; slug: string; approximate: true; publicUrl: string });
export interface CommonsMapData { entries: CommonsMapEntry[]; errors: string[] }
// Visual area anchor only: not a business address or a change to the Group's Place.
// OpenStreetMap/Nominatim Elk Rock Island centroid, checked 2026-12-27.
export const ELK_ROCK_ANCHOR: MapPoint = { latitude: 45.4359072, longitude: -122.6484555 };
export const PORTLAND_REGION = { latitude: 45.48, longitude: -122.65, latitudeDelta: 0.15, longitudeDelta: 0.15 };
export function validPoint(point: { latitude: unknown; longitude: unknown }): point is MapPoint {
  return typeof point.latitude === 'number' && typeof point.longitude === 'number' && Number.isFinite(point.latitude) && Number.isFinite(point.longitude) && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;
}
export function groupPublicHome(slug: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) throw new Error('The Group address is invalid.');
  const url = new URL(config.commonsPublicWebBaseUrl);
  const local = typeof __DEV__ !== 'undefined' && __DEV__ && url.protocol === 'http:';
  if ((url.protocol !== 'https:' && !local) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('The public website address is not configured correctly.');
  }
  return `${url.origin}/groups/${encodeURIComponent(slug)}`;
}
export async function fetchCommonsMap(): Promise<CommonsMapData> {
  const tasks: Promise<CommonsMapEntry>[] = [];
  tasks.push((async () => {
    const data = await fetchShopfront(config.commonsMapShopSlug);
    if (!data.place || data.place.latitude === null || data.place.longitude === null || !validPoint(data.place)) {
      throw new Error('The shop has no public map location.');
    }
    return { kind: 'shop' as const, id: `shop:${data.header.slug}`, title: data.header.name,
      summary: data.header.tagline, image: data.header.banner_url || data.placements[0]?.leaf.image_file || null,
      point: { latitude: data.place.latitude, longitude: data.place.longitude }, address: data.place.address || null,
      shop: { slug: data.header.slug, title: data.header.name } };
  })());
  if (config.commonsMapGroupSlug) tasks.push((async () => {
    const group = await publicCommonsGet<PublicGroupDetail>(`/api/public/groups/${encodeURIComponent(config.commonsMapGroupSlug)}`);
    return { kind: 'group' as const, id: `group:${group.id}`, title: group.title, summary: group.quick_intro,
      image: mediaUrl(group.background_image_url || group.profile_image_url), point: { ...ELK_ROCK_ANCHOR },
      approximate: true as const, slug: group.slug, publicUrl: groupPublicHome(group.slug) };
  })());
  const results = await Promise.allSettled(tasks);
  const entries: CommonsMapEntry[] = [], errors: string[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled') entries.push(result.value);
    else errors.push(makerError(result.reason));
  }
  if (!config.commonsMapGroupSlug) errors.push('The second Group is not connected to this preview yet.');
  return { entries, errors };
}
