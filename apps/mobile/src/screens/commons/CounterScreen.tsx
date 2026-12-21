import { useRef, useState } from 'react';
import { Image, Platform } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { useAuthStore } from '../../stores/authStore';
import { useCommonsStore } from '../../stores/commonsStore';
import { fetchMakerShops, makerError, placePieceNow } from '../../services/commons/commonsApi';
import { copyShopfrontLink, sharePlacedPhoto } from '../../services/commons/sharePiece';
import { pieceLabel, priceLabel } from '../../services/commons/types';
import { Action, Busy, Card, Copy, Failure, Heading, Notice, Screen, styles } from './ui';

export default function CounterScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsMaker'>) {
  const accountId = useAuthStore(state => state.user?.id);
  const pieces = useCommonsStore(state => accountId ? state.pieces[String(accountId)] : undefined) ?? [];
  const remember = useCommonsStore(state => state.remember);
  const [shopId, setShopId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const shops = useQuery({ queryKey: ['commons', 'maker-shops', accountId], queryFn: fetchMakerShops, enabled: !!accountId });
  const shop = shops.data?.find(row => row.id === shopId) ?? (shops.data?.length === 1 ? shops.data[0] : undefined);
  const localPieces = pieces.filter(row => row.shopId === shop?.id);
  const drafts = localPieces.filter(row => !row.placement);
  const placed = localPieces.filter(row => row.placement?.status === 'active');

  async function run(task: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError(''); setMessage('');
    try { await task(); } catch (error) { setError(makerError(error)); } finally { inFlight.current = false; setBusy(false); }
  }
  return <Screen>
    <Heading>Counter</Heading>
    {shops.isLoading && <Busy />}
    {shops.error && <Failure message={makerError(shops.error)} retry={() => void shops.refetch()} />}
    {shops.data?.length === 0 && <Card><Copy>No shops available for this account. Ask the shop owner to give you access.</Copy></Card>}
    {!shop && shops.data?.map(row => <Action key={row.id} title={row.title} onPress={() => setShopId(row.id)} />)}
    {shop && <>
      <Heading>{shop.title}</Heading>
      {(shops.data?.length ?? 0) > 1 && <Action title="Choose another shop" onPress={() => { setShopId(null); setError(''); setMessage(''); }} disabled={busy} />}
      <Action title="Post a piece" onPress={() => navigation.navigate('CommonsPost', { shop })} disabled={busy} />
      <Action title="Shopfront preview" onPress={() => navigation.navigate('CommonsPreview', { shop })} disabled={busy} />
      <Card><Heading>Catalog — coming soon</Heading><Copy>The full Counter list is not available yet. Only pieces saved during this app session are shown below.</Copy></Card>
      <Card><Heading>Today’s 5 — coming soon</Heading><Copy>Picking, ordering and scheduling the day’s pieces is coming soon. Followers choose a daily limit, five by default; it does not limit how many pieces you can post.</Copy></Card>
      {error ? <Failure message={error} /> : null}
      {message ? <Notice>{message}</Notice> : null}
      {busy && <Busy />}
      <Heading>Drafts and pieces awaiting placement</Heading>
      {drafts.length === 0 && <Copy>No drafts saved in this session.</Copy>}
      {drafts.map(row => <Card key={row.leaf.id}>
        <Heading>{pieceLabel(row.leaf.body_text)}</Heading><Copy>{row.leaf.body_text}</Copy>
        <Copy>{row.leaf.published_at ? 'Saved, not yet placed.' : 'Draft saved.'}</Copy>
        <Action title={`Place now: ${pieceLabel(row.leaf.body_text)}`} disabled={busy} onPress={() => void run(async () => {
          const placement = await placePieceNow(row.leaf.id, shop.id);
          remember(String(accountId), { shopId: shop.id, leaf: placement.leaf, placement });
          setMessage('Your piece is placed.');
        })} />
      </Card>)}
      <Heading>Scheduled — coming soon</Heading><Copy>Scheduled pieces and rescheduling will appear here when available.</Copy>
      <Heading>Placed in this session</Heading>
      {placed.length === 0 && <Copy>No pieces placed in this session.</Copy>}
      {placed.map(row => <Card key={row.leaf.id}>
        <Heading>{pieceLabel(row.leaf.body_text)}</Heading>
        {row.leaf.image_file && <Image source={{ uri: row.leaf.image_file }} style={styles.image} accessibilityLabel={pieceLabel(row.leaf.body_text)} />}
        <Copy>{row.leaf.body_text}</Copy>
        {priceLabel(row.leaf.offering) && <Copy>{priceLabel(row.leaf.offering)}</Copy>}
        <Copy>Price editing is coming later.</Copy>
        {Platform.OS !== 'ios' && <Copy>When sharing to Instagram, the Shopfront link is copied for you to paste into your caption.</Copy>}
        <Action title="Copy Shopfront link" disabled={busy} onPress={() => { try { copyShopfrontLink(shop.slug); setMessage('Shopfront link copied.'); } catch (error) { setError(makerError(error)); } }} />
        <Action title={`Share photo: ${pieceLabel(row.leaf.body_text)}`} disabled={busy || !row.leaf.image_file} onPress={() => void run(async () => {
          if (!row.leaf.image_file) return;
          const result = await sharePlacedPhoto(row.leaf.image_file, shop.slug);
          setMessage(result === 'dismissed' ? 'Sharing canceled. Your piece is still here.' : 'Back in Counter. Your piece is still here.');
        })} />
      </Card>)}
    </>}
  </Screen>;
}
