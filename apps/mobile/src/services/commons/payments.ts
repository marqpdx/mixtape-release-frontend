import type { CheckoutSession, BuyerDetails } from './checkout';

/** Load only on the local purchase path; the normal Notebook never initializes Stripe. */
export async function showTestPayment(session: CheckoutSession, merchant: string, buyer: BuyerDetails): Promise<'submitted' | 'canceled'> {
  if (!session.publishable_key?.startsWith('pk_test_') || !session.client_secret || !session.stripe_account?.startsWith('acct_')) {
    throw new Error('This order does not have a valid test payment setup. Refresh order status.');
  }
  const stripe: typeof import('@stripe/stripe-react-native') = require('@stripe/stripe-react-native');
  await stripe.initStripe({ publishableKey: session.publishable_key, stripeAccountId: session.stripe_account, urlScheme: 'mixtape' });
  const setup = await stripe.initPaymentSheet({ merchantDisplayName: merchant,
    paymentIntentClientSecret: session.client_secret, returnURL: 'mixtape://stripe-redirect',
    defaultBillingDetails: { name: buyer.name.trim(), email: buyer.email.trim() },
    allowsDelayedPaymentMethods: false });
  if (setup.error) throw new Error('The test payment screen could not open. Refresh order status before trying again.');
  const result = await stripe.presentPaymentSheet();
  if (result.error?.code === 'Canceled') return 'canceled';
  if (result.error) throw new Error('Payment was not completed. Refresh order status before trying again.');
  return 'submitted';
}
export async function handlePaymentReturn(url: string): Promise<void> {
  if (url.startsWith('mixtape://stripe-redirect')) {
    const stripe: typeof import('@stripe/stripe-react-native') = require('@stripe/stripe-react-native');
    await stripe.handleURLCallback(url);
  }
}
