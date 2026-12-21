import { axiosInstance } from '@mixtape/api/lib/axiosInstance';
import { fetchUserGroups } from '@mixtape/api/clients/group/groupApi';
import type { MakerLeaf, MakerShop, Placement, PreparedPhoto, Shopfront } from './types';

export async function fetchMakerShops(): Promise<MakerShop[]> {
  const groups = await fetchUserGroups();
  return groups.filter(group => (group.user_roles as string[] | null)?.some(role => role === 'owner' || role === 'admin'))
    .map(({ id, slug, title }) => ({ id, slug, title }));
}

export async function uploadPhoto(photo: PreparedPhoto): Promise<string> {
  const form = new FormData();
  // React Native's FormData accepts a local file descriptor, unlike DOM FormData.
  const file = { uri: photo.uri, name: 'piece.jpg', type: 'image/jpeg' };
  form.append('image', file as unknown as Blob);
  const response = await axiosInstance.post<{ id: string }>('/api/writing/leaves/upload-image', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.id;
}
export async function createPieceDraft(shopId: string, description: string, imageId: string): Promise<MakerLeaf> {
  const response = await axiosInstance.post<MakerLeaf>('/api/writing/leaves', {
    sponsor_type: 'group', sponsor_id: shopId, body_text: description,
    image_file: imageId, kind: 'image', publish: false,
  });
  return response.data;
}
/** Re-read first: a publish response can have been lost after the server committed it. */
export async function placePieceNow(leafId: string, shopId: string): Promise<Placement> {
  let leaf = (await axiosInstance.get<MakerLeaf>(`/api/writing/leaves/${leafId}`)).data;
  if (!leaf.published_at) leaf = (await axiosInstance.post<MakerLeaf>(`/api/writing/leaves/${leafId}/publish`)).data;
  const response = await axiosInstance.post<Placement[]>('/api/writing/placements/create', {
    leaf_id: leaf.id, targets: [{ type: 'group', id: shopId }],
  });
  const placement = response.data[0];
  if (!placement || placement.status !== 'active') throw new Error('The piece was saved but placement is not confirmed. Try placing it again.');
  return placement;
}
export async function fetchShopfront(slug: string, category?: string): Promise<Shopfront> {
  return (await axiosInstance.get<Shopfront>(`/api/commons/shopfronts/${encodeURIComponent(slug)}`, {
    params: category ? { category } : undefined,
  })).data;
}
export function makerError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
