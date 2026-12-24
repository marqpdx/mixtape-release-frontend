import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import type { MakerLeaf } from '../../services/commons/types';
import { Action, Copy, styles } from './ui';

export default function PieceGallery({ leaf, thumbnail = false }: { leaf: MakerLeaf; thumbnail?: boolean }) {
  const images = leaf.images?.length ? leaf.images : leaf.image_file ? [{ image_url: leaf.image_file, thumbnail_url: null }] : [];
  const [index, setIndex] = useState(0);
  const [width, setWidth] = useState(300);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const scroll = useRef<ScrollView>(null);
  useEffect(() => { setIndex(0); scroll.current?.scrollTo({ x: 0, animated: false }); }, [leaf.id, images.length]);
  function move(next: number) { setIndex(next); scroll.current?.scrollTo({ x: next * width, animated: true }); }
  if (!images.length) return <Copy>No photos for this piece.</Copy>;
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <ScrollView ref={scroll} horizontal pagingEnabled onMomentumScrollEnd={event => setIndex(Math.min(images.length - 1, Math.round(event.nativeEvent.contentOffset.x / width)))}>
      {images.map((image, i) => {
        const uri = thumbnail ? image.thumbnail_url || image.image_url : image.image_url;
        return <View key={i} style={{ width }}>
          {i === index && uri && !failed[uri] ? <Image source={{ uri }} style={styles.image} accessibilityLabel={`Photo ${i + 1} of ${images.length}`} onError={() => setFailed(state => ({ ...state, [uri]: true }))} /> : <Copy>{i === index ? 'Photo unavailable.' : `Photo ${i + 1}`}</Copy>}
        </View>;
      })}
    </ScrollView>
    <Copy>Photo {index + 1} of {images.length}</Copy>
    {Object.keys(failed).length > 0 && <Action title="Retry photos" onPress={() => setFailed({})} />}
    {images.length > 1 && <><Action title="Previous photo" disabled={index === 0} onPress={() => move(index - 1)} /><Action title="Next photo" disabled={index === images.length - 1} onPress={() => move(index + 1)} /></>}
  </View>;
}
