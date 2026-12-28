import { useState } from 'react';
import type { PublicShop } from '../../services/commons/types';
import { Image } from 'react-native';
import PieceGallery from './PieceGallery';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { fetchShopfront, makerError } from '../../services/commons/commonsApi';
import { pieceLabel, priceLabel } from '../../services/commons/types';
import { availabilityLabel } from '../../services/commons/shopper';
import { Action, Busy, Card, Copy, Failure, Heading, Screen, styles } from './ui';

export default function ShopfrontPreviewScreen({ route }: NativeStackScreenProps<RootStackParamList, 'CommonsPreview'>) {
  return <ShopfrontContents shop={route.params.shop} preview />;
}
export function PublicShopfrontScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsShopfront'>) {
  return <ShopfrontContents shop={route.params.shop} onOpen={leafId => navigation.navigate('CommonsPiece', { shop: route.params.shop, leafId })} />;
}
function ShopfrontContents({ shop, preview = false, onOpen }: { shop: PublicShop; preview?: boolean; onOpen?: (leafId: string) => void }) {
  const [category, setCategory] = useState<string | undefined>();
  const query = useQuery({ queryKey: ['commons', 'shopfront', shop.slug, category], queryFn: () => fetchShopfront(shop.slug, category) });
  return <Screen>
    {preview && <><Heading>Shopfront preview</Heading><Copy>This is a read-only view of what shoppers see.</Copy></>}
    {query.isLoading && <Busy />}
    {query.error && <Failure message={makerError(query.error)} retry={() => void query.refetch()} />}
    {!query.error && query.data && <>
      <Heading>{query.data.header.name}</Heading><Copy>{query.data.header.tagline}</Copy>
      {query.data.header.banner_url && <Image source={{ uri: query.data.header.banner_url }} style={styles.image} accessibilityLabel={`${shop.title} banner`} />}
      {query.data.place && <Card><Copy>{query.data.place.name}</Copy>{query.data.place.address && <Copy>{query.data.place.address}</Copy>}{query.data.place.hours && <Copy>{query.data.place.hours}</Copy>}</Card>}
      <Action title="All pieces" onPress={() => setCategory(undefined)} />
      {query.data.categories.map(row => <Action key={row.id} title={row.name} onPress={() => setCategory(row.slug)} />)}
      {query.data.placements.length === 0 && <Copy>No placed pieces to show.</Copy>}
      {query.data.placements.map(row => <Card key={row.id}>
        <Heading>{pieceLabel(row.leaf.body_text)}</Heading>
        {onOpen ? <>
          {row.leaf.image_file && <Image source={{ uri: row.leaf.image_file }} style={styles.image} accessibilityLabel={`${pieceLabel(row.leaf.body_text)} cover`} />}
          {priceLabel(row.leaf.offering) && <Copy>{priceLabel(row.leaf.offering)}</Copy>}
          <Copy>{availabilityLabel(row.leaf.offering)}</Copy>
          <Action title={`View piece: ${pieceLabel(row.leaf.body_text)}`} onPress={() => onOpen(row.leaf.id)} />
        </> : <>
          <PieceGallery leaf={row.leaf} />
          <Copy>{row.leaf.body_text}</Copy>{priceLabel(row.leaf.offering) && <Copy>{priceLabel(row.leaf.offering)}</Copy>}
        </>}
      </Card>)}
    </>}
  </Screen>;
}
