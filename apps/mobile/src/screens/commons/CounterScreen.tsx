import { useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { useAuthStore } from '../../stores/authStore';
import { useMakerCatalog } from '../../hooks/useMakerCatalog';
import { commonsKeys, fetchMakerShops, makerError, placePieceNow } from '../../services/commons/commonsApi';
import { copyShopfrontLink, sharePlacedPhoto } from '../../services/commons/sharePiece';
import { pieceLabel, priceLabel, type CatalogState } from '../../services/commons/types';
import { localTime } from '../../services/commons/schedule';
import PieceGallery from './PieceGallery';
import { Action, Busy, Card, Copy, Failure, Heading, Notice, Screen } from './ui';

export default function CounterScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsMaker'>) {
  const accountId = useAuthStore(state => state.user?.id);
  const client = useQueryClient();
  const [shopId, setShopId] = useState<string | null>(null);
  const [filter, setFilter] = useState<CatalogState>('draft');
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const shops = useQuery({ queryKey: ['commons', 'maker-shops', accountId], queryFn: fetchMakerShops, enabled: !!accountId });
  const shop = shops.data?.find(row => row.id === shopId) ?? (shops.data?.length === 1 ? shops.data[0] : undefined);
  const catalog = useMakerCatalog(accountId, shop?.slug, filter);
  async function run(task: () => Promise<void>) {
    if (flight.current) return;
    flight.current = true; setBusy(true); setError(''); setMessage('');
    try { await task(); }
    catch (error) { setError(makerError(error)); }
    finally {
      if (shop) {
        void client.invalidateQueries({ queryKey: commonsKeys.catalog(accountId, shop.slug) });
        void client.invalidateQueries({ queryKey: commonsKeys.shopfront(shop.slug) });
      }
      flight.current = false; setBusy(false);
    }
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
      <Action title="Today’s 5" onPress={() => navigation.navigate('CommonsToday', { shop })} disabled={busy} />
      <Action title="Shopfront preview" onPress={() => navigation.navigate('CommonsPreview', { shop })} disabled={busy} />
      <Copy>Followers choose a daily limit, five by default. You can post more than five pieces.</Copy>
      {(['draft', 'scheduled', 'placed'] as const).map(state => <Action key={state} title={{ draft: 'Drafts', scheduled: 'Scheduled', placed: 'Placed' }[state]} onPress={() => { setFilter(state); setError(''); setMessage(''); }} disabled={busy} />)}
      <Heading>{{ draft: 'Drafts', scheduled: 'Scheduled', placed: 'Placed' }[filter]}</Heading>
      <Action title="Refresh Counter" disabled={busy || catalog.isFetching} onPress={() => void catalog.refetch()} />
      {catalog.isLoading && <Busy />}
      {catalog.error && <Failure message={makerError(catalog.error)} retry={() => void catalog.refetch()} />}
      {error ? <Failure message={error} /> : null}
      {message ? <Notice>{message}</Notice> : null}
      {busy && <Busy />}
      {!catalog.isLoading && !catalog.error && catalog.pieces.length === 0 && <Copy>No {filter === 'draft' ? 'draft' : filter} pieces.</Copy>}
      {catalog.pieces.map(leaf => <Card key={leaf.id}>
        <Heading>{pieceLabel(leaf.body_text)}</Heading><PieceGallery leaf={leaf} thumbnail />
        <Copy>{leaf.body_text}</Copy>
        {leaf.placements.filter(row => row.status === 'scheduled' && !row.appeared_at).map(row => <Copy key={row.id}>Scheduled: {localTime(row.scheduled_for)} (device time)</Copy>)}
        {priceLabel(leaf.offering) && <Copy>{priceLabel(leaf.offering)}</Copy>}
        <Copy>Price editing is coming later.</Copy>
        <Action title={`Edit piece: ${pieceLabel(leaf.body_text)}`} disabled={busy} onPress={() => navigation.navigate('CommonsPost', { shop, leafId: leaf.id })} />
        {leaf.state === 'draft' && <Action title={`Place now: ${pieceLabel(leaf.body_text)}`} disabled={busy} onPress={() => void run(async () => {
          await placePieceNow(leaf.id, shop.id); setMessage('Your piece is placed.');
        })} />}
        {leaf.state === 'placed' && <>
          {Platform.OS !== 'ios' && <Copy>When sharing to Instagram, the Shopfront link is copied for you to paste into your caption.</Copy>}
          <Action title="Copy Shopfront link" disabled={busy} onPress={() => { try { copyShopfrontLink(shop.slug); setMessage('Shopfront link copied.'); } catch (error) { setError(makerError(error)); } }} />
          <Action title={`Share photo: ${pieceLabel(leaf.body_text)}`} disabled={busy || !leaf.image_file} onPress={() => void run(async () => {
            if (!leaf.image_file) return;
            const result = await sharePlacedPhoto(leaf.image_file, shop.slug);
            setMessage(result === 'dismissed' ? 'Sharing canceled. Your piece is still here.' : 'Back in Counter. Your piece is still here.');
          })} />
        </>}
      </Card>)}
      {catalog.hasNextPage && <Action title="Load more pieces" disabled={catalog.isFetchingNextPage || busy} onPress={() => void catalog.fetchNextPage()} />}
    </>}
  </Screen>;
}
