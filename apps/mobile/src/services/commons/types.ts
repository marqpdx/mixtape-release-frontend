import type { Leaf } from '@mixtape/core/types/leaf';

export interface MakerShop { id: string; slug: string; title: string }
export type PublicShop = Pick<MakerShop, 'slug' | 'title'>;
export interface PreparedPhoto {
  uri: string;
  thumbnailUri: string;
  width: number;
  height: number;
}
export interface Offering { slug?: string; price: number; currency: string; availability: string; fulfilment_options?: string[] }
export interface GalleryImage {
  id: string | null;
  position: number;
  image_file: string;
  image_url: string | null;
  thumbnail_file: string | null;
  thumbnail_url: string | null;
  shared?: boolean;
}
export interface ImageInput { image_file: string; thumbnail_file?: string | null; shared?: boolean }
export interface MakerLeaf extends Leaf { offering?: Offering | null; images?: GalleryImage[] }
export interface PlacementSummary { id: string; status: 'active' | 'scheduled' | 'rescinded'; scheduled_for: string | null; appeared_at: string | null }
export type CatalogState = 'draft' | 'scheduled' | 'placed';
export interface CatalogLeaf extends MakerLeaf { state: CatalogState; placements: PlacementSummary[] }
export interface CatalogPage { count: number; next: string | null; previous: string | null; results: CatalogLeaf[] }
export interface Placement { id: string; status: 'active' | 'scheduled' | 'rescinded'; leaf: MakerLeaf; scheduled_for: string | null }
export interface SessionPiece {
  shopId: string;
  leaf: MakerLeaf;
  placement: Placement | null;
}
export interface Shopfront {
  header: { slug: string; name: string; tagline: string; banner_url: string | null };
  place: { name: string; latitude: number | null; longitude: number | null; address?: string; hours?: string } | null;
  categories: { id: string | number; slug: string; name: string }[];
  placements: Placement[];
}
export const pieceLabel = (description: string): string => description.trim().split(/\r?\n/)[0] || 'Piece';
export function priceLabel(offering?: Offering | null): string | null {
  if (!offering) return null;
  try {
    const format = new Intl.NumberFormat(undefined, { style: 'currency', currency: offering.currency });
    return format.format(offering.price / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
  } catch { return null; }
}
