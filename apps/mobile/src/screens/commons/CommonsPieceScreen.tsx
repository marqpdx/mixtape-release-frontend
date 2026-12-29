import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { fetchPublicPiece, shopperKeys, availabilityLabel } from '../../services/commons/shopper';
import { canBuy } from '../../services/commons/checkout';
import { makerError } from '../../services/commons/commonsApi';
import { pieceLabel, priceLabel } from '../../services/commons/types';
import PieceGallery from './PieceGallery';
import { Action, Busy, Card, Copy, Failure, Heading, Notice, Screen } from './ui';

export default function CommonsPieceScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsPiece'>) {
  const { shop, leafId } = route.params;
  const query = useQuery({ queryKey: shopperKeys.piece(shop.slug, leafId),
    queryFn: () => fetchPublicPiece(shop.slug, leafId), staleTime: 0, refetchOnMount: 'always' });
  // A failed refresh must not continue presenting a stale price or availability.
  const data = query.error || !query.isFetchedAfterMount ? undefined : query.data;
  const leaf = data?.placement.leaf;
  const price = priceLabel(leaf?.offering);
  return <Screen>
    {!query.error && !query.isFetchedAfterMount && <Busy />}
    {query.error && <Failure message={makerError(query.error)} retry={() => void query.refetch()} />}
    {data && leaf && <>
      <Copy>{data.shopfront.header.name}</Copy>
      <Heading>{pieceLabel(leaf.body_text)}</Heading>
      <PieceGallery key={leaf.id} leaf={leaf} />
      <Copy>{leaf.body_text}</Copy>
      {price && <Heading>{price}</Heading>}
      <Notice>{availabilityLabel(leaf.offering)}</Notice>
      {canBuy(leaf.offering) && <Action title="Buy for pickup (test)" disabled={query.isFetching}
        onPress={() => navigation.navigate('CommonsCheckout', { shop, leafId })} />}
      {data.shopfront.place && <Card>
        <Copy>{data.shopfront.place.name}</Copy>
        {!!data.shopfront.place.address && <Copy>{data.shopfront.place.address}</Copy>}
        {!!data.shopfront.place.hours && <Copy>{data.shopfront.place.hours}</Copy>}
      </Card>}
      <Action title={query.isFetching ? 'Refreshing…' : 'Refresh availability'} disabled={query.isFetching} onPress={() => void query.refetch()} />
    </>}
    <Action title="Back to Shopfront" onPress={() => navigation.goBack()} />
  </Screen>;
}
