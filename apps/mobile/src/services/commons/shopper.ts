import { config } from '../../config/env';
import { fetchShopfront } from './commonsApi';
import type { Offering, Placement, Shopfront } from './types';

export const shopperKeys = {
  piece: (slug: string, leafId: string) => ['commons', 'public-piece', config.apiUrl, slug, leafId] as const,
};
export interface PublicPiece { shopfront: Shopfront; placement: Placement }

/** Re-read the public placement; route params never supply private or stale Leaf data. */
export async function fetchPublicPiece(slug: string, leafId: string): Promise<PublicPiece> {
  const shopfront = await fetchShopfront(slug);
  const placement = shopfront.placements.find(row => row.status === 'active' && row.leaf.id === leafId);
  if (!placement) throw new Error('This piece is no longer on this Shopfront.');
  return { shopfront, placement };
}

export function availabilityLabel(offering?: Offering | null): string {
  if (!offering) return 'Not offered for sale';
  switch (offering.availability) {
    case 'available': case 'unlimited': return 'Available';
    case 'on_hold': return 'On hold';
    case 'sold': return 'Sold';
    default: return 'Availability not confirmed';
  }
}
