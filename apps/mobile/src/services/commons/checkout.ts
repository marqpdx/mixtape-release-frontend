import { config } from '../../config/env';
import type { Offering } from './types';

export interface BuyerDetails { name: string; email: string }
export interface CheckoutSession {
  apiUrl: string; order_id: string; guest_access_token: string;
  client_secret: string | null; publishable_key?: string; stripe_account?: string;
  amount: number; currency: string; hold_expires_at: string | null; free?: boolean;
}
export interface GuestOrder {
  order_id: string; status: string; amount: number; currency: string; hold_expires_at: string | null;
}
export class CheckoutFailure extends Error {
  constructor(message: string, readonly uncertain = false) { super(message); }
}

/** This first purchase slice is restricted to the local demo, even if pilot flags leak. */
export function localTestCheckout(): boolean {
  if (!config.pilotCommons || !config.commonsMapPreview || config.appEnv === 'production') return false;
  try {
    const { hostname } = new URL(config.apiUrl);
    return /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(hostname);
  } catch { return false; }
}
export function canBuy(offering?: Offering | null): boolean {
  return localTestCheckout() && !!offering?.slug && Number.isSafeInteger(offering.price) && offering.price >= 0
    && ['available', 'unlimited'].includes(offering.availability) && !!offering.fulfilment_options?.includes('pickup');
}
export function buyerError(buyer: BuyerDetails): string | null {
  if (!buyer.name.trim() || buyer.name.trim().length > 255) return 'Enter your name (up to 255 characters).';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email.trim())) return 'Enter a valid email address.';
  return null;
}
const sessions = new Map<string, CheckoutSession>();
const uncertain = new Set<string>();
export const checkoutKey = (shop: string, leaf: string) => JSON.stringify([config.apiUrl, shop, leaf]);
// Capability and client secret stay in memory: never route params, logs or AsyncStorage.
export const currentCheckout = (key: string) => sessions.get(key);
export const checkoutUncertain = (key: string) => uncertain.has(key);

async function request<T>(path: string, body?: object): Promise<T> {
  if (!localTestCheckout()) throw new CheckoutFailure('Test checkout is available only in the local demo.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(new URL(path, config.apiUrl).href, {
      method: body ? 'POST' : 'GET', credentials: 'omit', signal: controller.signal,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      if (response.status >= 500) throw new CheckoutFailure('Checkout could not be confirmed. Please check with the shop before trying again.', !!body);
      if (response.status === 404) throw new CheckoutFailure('This piece or order is no longer available. Refresh availability.');
      const data = await response.json().catch(() => ({})) as { code?: string };
      const messages: Record<string, string> = {
        test_payments_not_configured: 'Test payments are not configured for this demo yet.',
        email_hash_key_not_configured: 'Guest checkout is not configured for this demo yet.',
        vendor_not_connected: 'This shop has not connected test payments yet.',
        charges_disabled: 'This shop cannot accept test payments yet.',
        offering_sold: 'This piece has sold. Refresh availability.',
        offering_on_hold: 'Another shopper has this piece on hold. Please try later.',
        fulfilment_unavailable: 'Pickup is not available for this piece.',
      };
      throw new CheckoutFailure(response.status === 429 ? 'Please wait a minute before trying again.'
        : messages[data.code ?? ''] ?? 'Checkout could not start. Check your details and refresh availability.');
    }
    return await response.json() as T;
  } catch (error) {
    if (error instanceof CheckoutFailure) throw error;
    throw new CheckoutFailure(body ? 'The connection was interrupted. Checkout may have started; check with the shop before trying again.'
      : 'Order status could not be checked. Please refresh.', !!body);
  } finally { clearTimeout(timer); }
}

export async function startCheckout(key: string, shopSlug: string, offering: Offering, buyer: BuyerDetails): Promise<CheckoutSession> {
  if (sessions.has(key)) return sessions.get(key)!;
  if (uncertain.has(key)) throw new CheckoutFailure('Checkout may already have started. Check with the shop before trying again.', true);
  const invalid = buyerError(buyer);
  if (invalid) throw new CheckoutFailure(invalid);
  if (!canBuy(offering)) throw new CheckoutFailure('This piece is not available for pickup. Refresh availability.');
  // Block duplicate POSTs, including retries after a lost response. No automatic mutation retry.
  uncertain.add(key);
  try {
    const response = await request<Omit<CheckoutSession, 'apiUrl'>>('/api/bazaar/checkout', {
      shop_slug: shopSlug, offering_slug: offering.slug, buyer_name: buyer.name.trim(),
      buyer_email: buyer.email.trim(), fulfilment_method: 'pickup', payment_mode: 'test',
    });
    if (!response.order_id || !response.guest_access_token || !Number.isSafeInteger(response.amount)) {
      throw new CheckoutFailure('Checkout started but its response could not be read. Please check with the shop.', true);
    }
    const session = { ...response, apiUrl: config.apiUrl };
    sessions.set(key, session); uncertain.delete(key);
    return session;
  } catch (error) {
    if (error instanceof CheckoutFailure && !error.uncertain) uncertain.delete(key);
    throw error;
  }
}
export async function readGuestOrder(session: CheckoutSession): Promise<GuestOrder> {
  if (session.apiUrl !== config.apiUrl) throw new CheckoutFailure('The demo connection changed. Return to this order in its original demo.');
  return request(`/api/bazaar/checkout/${encodeURIComponent(session.order_id)}?t=${encodeURIComponent(session.guest_access_token)}`);
}
export function holdSeconds(expires: string | null, now = Date.now()): number {
  const end = Date.parse(expires ?? '');
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
}
export const orderConfirmed = (status?: string) => ['confirmed', 'fulfilling', 'delivered', 'completed'].includes(status ?? '');
export function releaseCheckout(key: string): void { sessions.delete(key); uncertain.delete(key); }
