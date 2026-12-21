import type { Leaf } from '@mixtape/core/types/leaf';

export interface MakerShop { id: string; slug: string; title: string }
export interface PreparedPhoto {
  uri: string;
  thumbnailUri: string;
  width: number;
  height: number;
}
export interface Offering { price: number; currency: string; availability: string }
export interface MakerLeaf extends Leaf { offering?: Offering | null }
export interface Placement { id: string; status: 'active' | 'scheduled' | 'rescinded'; leaf: MakerLeaf; scheduled_for: string | null }
export interface SessionPiece {
  shopId: string;
  leaf: MakerLeaf;
  placement: Placement | null;
}
export interface Shopfront {
  header: { slug: string; name: string; tagline: string; banner_url: string | null };
  place: { name: string; address?: string; hours?: string } | null;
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
