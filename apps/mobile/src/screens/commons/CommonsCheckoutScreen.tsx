import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, TextInput } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { fetchPublicPiece, shopperKeys } from '../../services/commons/shopper';
import { buyerError, canBuy, checkoutKey, checkoutUncertain, currentCheckout, holdSeconds,
  localTestCheckout, orderConfirmed, readGuestOrder, releaseCheckout, startCheckout,
  type CheckoutSession, type GuestOrder } from '../../services/commons/checkout';
import { handlePaymentReturn, showTestPayment } from '../../services/commons/payments';
import { pieceLabel, priceLabel } from '../../services/commons/types';
import { Action, Busy, Card, Copy, Failure, Heading, Notice, Screen, styles } from './ui';

export default function CommonsCheckoutScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsCheckout'>) {
  const { shop, leafId } = route.params;
  const key = checkoutKey(shop.slug, leafId);
  const cache = useQueryClient();
  const [session, setSession] = useState<CheckoutSession | undefined>(() => currentCheckout(key));
  const [order, setOrder] = useState<GuestOrder>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(Date.now());
  const lock = useRef(false);
  const alive = useRef(true);
  const query = useQuery({ queryKey: shopperKeys.piece(shop.slug, leafId),
    queryFn: () => fetchPublicPiece(shop.slug, leafId), staleTime: 0, refetchOnMount: 'always' });
  const data = query.error || !query.isFetchedAfterMount ? undefined : query.data;
  const leaf = data?.placement.leaf;
  const confirmed = orderConfirmed(order?.status);
  const seconds = holdSeconds(order?.hold_expires_at ?? session?.hold_expires_at ?? null, now);
  const pending = order?.status === 'pending';
  const buyer = { name, email };
  const [statusError, setStatusError] = useState('');

  usePreventRemove(busy, () => Alert.alert('Checkout is in progress', 'Please finish or close the payment screen first.'));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const sub = Linking.addEventListener('url', event => { void handlePaymentReturn(event.url).catch(() => {}); });
    void Linking.getInitialURL().then(url => { if (url) return handlePaymentReturn(url); }).catch(() => {});
    return () => { clearInterval(tick); sub.remove(); };
  }, []);

  async function refreshOrder(active = session) {
    if (!active) return;
    try {
      const latest = await readGuestOrder(active);
      if (!alive.current) return;
      setOrder(latest); setStatusError('');
      if (latest.status !== 'pending') {
        void cache.invalidateQueries({ queryKey: shopperKeys.piece(shop.slug, leafId) });
        void cache.invalidateQueries({ queryKey: ['commons', 'shopfront', shop.slug] });
      }
    } catch { if (alive.current) setStatusError('Order status could not be checked. Refresh before making another payment.'); }
  }
  useEffect(() => {
    if (!session || (order && order.status !== 'pending')) return;
    let stopped = false, reading = false;
    const refresh = async () => {
      if (stopped || reading || (AppState.currentState && AppState.currentState !== 'active')) return;
      reading = true; await refreshOrder(session); reading = false;
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    const app = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { stopped = true; clearInterval(timer); app.remove(); };
  }, [session, order?.status]); // Refresh from the server; PaymentSheet completion alone is not an order confirmation.

  async function pay() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try {
      if (buyerError(buyer)) throw new Error(buyerError(buyer)!);
      let active = session;
      if (!active) {
        const latest = await fetchPublicPiece(shop.slug, leafId);
        if (!canBuy(latest.placement.leaf.offering)) throw new Error('This piece is no longer available for pickup. Refresh availability.');
        active = await startCheckout(key, shop.slug, latest.placement.leaf.offering!, buyer);
        if (alive.current) setSession(active);
      }
      const latest = await readGuestOrder(active);
      if (alive.current) { setOrder(latest); setStatusError(''); }
      if (orderConfirmed(latest.status)) return;
      if (latest.status !== 'pending' || !holdSeconds(latest.hold_expires_at)) {
        throw new Error('This hold is no longer active. Refresh order status.');
      }
      const result = await showTestPayment(active, data?.shopfront.header.name ?? shop.title, buyer);
      if (alive.current) setNotice(result === 'canceled'
        ? 'Payment closed. Your piece stays on hold until the timer ends. You can resume this same checkout.'
        : 'Payment submitted. Waiting for the shop to confirm the order.');
      await refreshOrder(active);
    } catch (failure) {
      if (alive.current) setError(failure instanceof Error ? failure.message : 'Checkout could not complete. Refresh order status.');
      await refreshOrder();
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  }

  if (!localTestCheckout()) return <Screen><Notice>Test checkout is available only in the local demo.</Notice></Screen>;
  return <Screen>
    <Notice>Demo purchase · test cards only · no live payment</Notice>
    <Heading>{leaf ? pieceLabel(leaf.body_text) : shop.title}</Heading>
    {!session && !data && !query.error && <Busy />}
    {!session && query.error && <Failure message="Availability could not be checked." retry={() => void query.refetch()} />}
    {!!error && <Failure message={error} />}
    {!!notice && <Notice>{notice}</Notice>}
    {!!statusError && <Failure message={statusError} />}
    {confirmed ? <>
      <Heading>Order confirmed</Heading>
      <Copy>Thank you. Your test order is confirmed for pickup.</Copy>
      <Copy>Order {order?.order_id}</Copy>
    </> : <>
      {(session || (leaf && canBuy(leaf.offering))) && <>
        <Heading>{priceLabel(session ? { price: session.amount, currency: session.currency, availability: '' } : leaf?.offering)}</Heading>
        <Copy>Pickup</Copy>
        <Copy>Your name</Copy>
        <TextInput accessibilityLabel="Your name" value={name} onChangeText={setName} editable={!busy}
          autoComplete="name" maxLength={255} style={[styles.input, { minHeight: 48 }]} />
        <Copy>Email</Copy>
        <TextInput accessibilityLabel="Email" value={email} onChangeText={setEmail} editable={!busy}
          keyboardType="email-address" autoCapitalize="none" autoComplete="email" style={[styles.input, { minHeight: 48 }]} />
        {session && <>
          <Copy>Order {session.order_id}</Copy>
          <Notice>{order?.status === 'cancelled' ? 'This order was cancelled. No new payment will be made.'
            : pending && seconds > 0 ? `Held for ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
            : pending ? 'The hold has expired. Checking the final order status before another checkout.'
            : 'Checking order status…'}</Notice>
          <Action title="Refresh order status" disabled={busy} onPress={() => void refreshOrder()} />
        </>}
        {(!session || (pending && seconds > 0 && !statusError)) && <Action
          title={busy ? 'Opening payment…' : session ? 'Resume test payment' : 'Continue to test payment'}
          disabled={busy || !!buyerError(buyer) || checkoutUncertain(key)} onPress={() => void pay()} />}
        {order?.status === 'cancelled' && <Action title="Check availability for a new purchase" disabled={busy} onPress={() => {
          releaseCheckout(key); setSession(undefined); setOrder(undefined); setError(''); setNotice(''); void query.refetch();
        }} />}
      </>}
      {!session && leaf && !canBuy(leaf.offering) && <Notice>This piece is not available for pickup checkout.</Notice>}
      {checkoutUncertain(key) && <Notice>A checkout request may already have reached the shop. Check with the shop before trying again.</Notice>}
    </>}
    {data?.shopfront.place && <Card><Heading>Pickup at {data.shopfront.place.name}</Heading>
      {!!data.shopfront.place.address && <Copy>{data.shopfront.place.address}</Copy>}
      {!!data.shopfront.place.hours && <Copy>{data.shopfront.place.hours}</Copy>}
    </Card>}
    <Action title="Back to piece" disabled={busy} onPress={() => navigation.goBack()} />
  </Screen>;
}
