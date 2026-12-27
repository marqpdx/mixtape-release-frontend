import { axiosInstance } from '@mixtape/api/lib/axiosInstance';
import { fetchUserGroups } from '@mixtape/api/clients/group/groupApi';
import { normalizeLeaf, normalizeShopfront } from './media';
import { publicCommonsGet } from './publicApi';
import type { CatalogLeaf, CatalogPage, CatalogState, ImageInput, MakerLeaf, MakerShop, Placement, PlacementSummary, PreparedPhoto, Shopfront } from './types';

export const commonsKeys = {
  catalog: (accountId?: string | number, slug?: string) => ['commons', 'catalog', accountId, slug] as const,
  piece: (accountId: string | number | undefined, slug: string, leafId: string | undefined) => ['commons', 'piece', accountId, slug, leafId] as const,
  shopfront: (slug: string) => ['commons', 'shopfront', slug] as const,
};
export async function fetchMakerShops(): Promise<MakerShop[]> {
  const groups = await fetchUserGroups();
  return groups.filter(group => (group.user_roles as string[] | null)?.some(role => ['owner', 'admin', 'steward'].includes(role)))
    .map(({ id, slug, title }) => ({ id, slug, title }));
}
async function uploadJpeg(uri: string, name: string): Promise<string> {
  const form = new FormData();
  // React Native FormData supports a local file descriptor.
  form.append('image', { uri, name, type: 'image/jpeg' } as unknown as Blob);
  return (await axiosInstance.post<{ id: string }>('/api/writing/leaves/upload-image', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })).data.id;
}
/** Cache each successful half so a failed thumbnail upload does not re-upload the full photo. */
export async function uploadPhoto(photo: PreparedPhoto, receipt: Partial<ImageInput> = {}): Promise<ImageInput> {
  receipt.image_file ??= await uploadJpeg(photo.uri, 'piece.jpg');
  receipt.thumbnail_file ??= await uploadJpeg(photo.thumbnailUri, 'piece-thumbnail.jpg');
  return { image_file: receipt.image_file, thumbnail_file: receipt.thumbnail_file };
}
export async function createPieceDraft(shopId: string, description: string, images: ImageInput[]): Promise<MakerLeaf> {
  return normalizeLeaf((await axiosInstance.post<MakerLeaf>('/api/writing/leaves', {
    sponsor_type: 'group', sponsor_id: shopId, body_text: description,
    images, kind: 'image', publish: false,
  })).data);
}
export async function fetchPiece(leafId: string): Promise<MakerLeaf> {
  return normalizeLeaf((await axiosInstance.get<MakerLeaf>(`/api/writing/leaves/${encodeURIComponent(leafId)}`)).data);
}
export async function updatePiece(leafId: string, description: string, images: ImageInput[]): Promise<MakerLeaf> {
  return normalizeLeaf((await axiosInstance.patch<MakerLeaf>(`/api/writing/leaves/${encodeURIComponent(leafId)}`, {
    body_text: description, images,
  })).data);
}
export async function fetchCatalog(slug: string, page = 1, state?: CatalogState): Promise<CatalogPage> {
  const data = (await axiosInstance.get<CatalogPage>(`/api/commons/groups/${encodeURIComponent(slug)}/catalog`, {
    params: { page, ...(state ? { state } : {}) },
  })).data;
  return { ...data, results: data.results.map(normalizeLeaf) };
}
/** Numeric page extraction only: never follow a server-supplied URL with auth headers. */
export function nextCatalogPage(next: string | null): number | undefined {
  if (!next) return undefined;
  try { const value = Number(new URL(next, 'https://pagination.invalid').searchParams.get('page')); return Number.isSafeInteger(value) && value > 1 ? value : undefined; }
  catch { return undefined; }
}
export async function findCatalogPiece(slug: string, id: string): Promise<CatalogLeaf> {
  let page: number | undefined = 1;
  const seen = new Set<number>();
  while (page && !seen.has(page)) {
    seen.add(page);
    const data = await fetchCatalog(slug, page);
    const piece = data.results.find(row => row.id === id);
    if (piece) return piece;
    page = nextCatalogPage(data.next);
  }
  throw new Error('This piece is no longer in the shop. Refresh Counter.');
}
/** Re-read first: a publish response can have been lost after the server committed it. */
export async function placePieceNow(leafId: string, shopId: string): Promise<Placement> {
  let leaf = await fetchPiece(leafId);
  if (!leaf.published_at) leaf = (await axiosInstance.post<MakerLeaf>(`/api/writing/leaves/${leafId}/publish`)).data;
  const placement = (await axiosInstance.post<Placement[]>('/api/writing/placements/create', {
    leaf_id: leaf.id, targets: [{ type: 'group', id: shopId }],
  })).data[0];
  if (!placement || placement.status !== 'active') throw new Error('The piece was saved but placement is not confirmed. Try placing it again.');
  return { ...placement, leaf: normalizeLeaf(placement.leaf) };
}
export async function schedulePiece(leafId: string, shop: MakerShop, when: string): Promise<PlacementSummary> {
  if (!Number.isFinite(Date.parse(when)) || Date.parse(when) <= Date.now()) throw new Error('Choose a time in the future.');
  // Reconcile after a lost write response before creating a new schedule.
  const current = await findCatalogPiece(shop.slug, leafId);
  const pending = current.placements.filter(row => row.status === 'scheduled' && !row.appeared_at);
  if (pending.length > 1) throw new Error('This piece has multiple pending appearances. Open the piece and choose the appearance to move.');
  if (pending.length === 1) {
    if (Date.parse(pending[0].scheduled_for ?? '') === Date.parse(when)) return pending[0];
    return reschedulePiece(pending[0].id, when);
  }
  if (current.state === 'placed') throw new Error('This piece has already appeared. Refresh Counter.');
  const placement = (await axiosInstance.post<(Placement & PlacementSummary)[]>('/api/writing/placements/create', {
    leaf_id: leafId, targets: [{ type: 'group', id: shop.id }], scheduled_for: when,
  })).data[0];
  if (!placement || placement.status !== 'scheduled') throw new Error('Schedule is not confirmed. Refresh Counter before retrying.');
  return placement;
}
export async function reschedulePiece(id: string, when: string): Promise<PlacementSummary> {
  if (!Number.isFinite(Date.parse(when)) || Date.parse(when) <= Date.now()) throw new Error('Choose a time in the future.');
  return (await axiosInstance.patch<PlacementSummary>(`/api/writing/placements/${encodeURIComponent(id)}`, { scheduled_for: when })).data;
}
export async function fetchShopfront(slug: string, category?: string): Promise<Shopfront> {
  return normalizeShopfront(await publicCommonsGet<Shopfront>(`/api/commons/shopfronts/${encodeURIComponent(slug)}`, category ? { category } : undefined));
}
export function makerError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
