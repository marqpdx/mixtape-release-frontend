import { useEffect, useRef, useState } from 'react';
import { Alert, Image, TextInput } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { usePreventRemove } from '@react-navigation/native';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { useAuthStore } from '../../stores/authStore';
import { useCommonsStore } from '../../stores/commonsStore';
import { createPieceDraft, makerError, placePieceNow, uploadPhoto } from '../../services/commons/commonsApi';
import { discardPhoto, pickPiecePhoto } from '../../services/commons/photos';
import type { MakerLeaf, PreparedPhoto } from '../../services/commons/types';
import { Action, Busy, Card, Copy, Failure, Heading, Notice, Screen, styles } from './ui';

export default function PostPieceScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsPost'>) {
  const { shop } = route.params;
  const accountId = useAuthStore(state => state.user?.id);
  const remember = useCommonsStore(state => state.remember);
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const mounted = useRef(true);
  const heldPhoto = useRef<PreparedPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<MakerLeaf | null>(null);
  const uploadId = useRef<string | null>(null);
  const flight = useRef(false);
  const [done, setDone] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (heldPhoto.current) void discardPhoto(heldPhoto.current); }; }, []);
  usePreventRemove(!done && (busy || !!photo || !!description), ({ data }) => {
    if (busy) return;
    Alert.alert('Leave this piece?', saved ? 'The saved piece remains in Counter. Unsaved changes will be discarded.' : 'Your unsaved description and photo will be discarded.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => { if (done) navigation.goBack(); }, [done, navigation]);

  async function choose(source: 'camera' | 'library') {
    if (flight.current) return;
    flight.current = true; setBusy(true); setError('');
    try {
      const next = await pickPiecePhoto(source);
      if (!mounted.current) { if (next) await discardPhoto(next); return; }
      if (next) {
        if (heldPhoto.current) await discardPhoto(heldPhoto.current);
        heldPhoto.current = next; setPhoto(next); uploadId.current = null;
      }
    } catch (error) { setError(makerError(error)); }
    finally { flight.current = false; setBusy(false); }
  }
  async function submit(place: boolean) {
    if (flight.current || !photo || !description.trim() || !accountId) return;
    flight.current = true; setBusy(true); setError('');
    try {
      let leaf = saved;
      if (!leaf) {
        uploadId.current ??= await uploadPhoto(photo);
        leaf = await createPieceDraft(shop.id, description.trim(), uploadId.current);
        setSaved(leaf);
        remember(String(accountId), { shopId: shop.id, leaf, placement: null });
      }
      if (place) {
        const placement = await placePieceNow(leaf.id, shop.id);
        remember(String(accountId), { shopId: shop.id, leaf: placement.leaf, placement });
      }
      setDone(true);
    } catch (error) { setError(makerError(error)); }
    finally { flight.current = false; setBusy(false); }
  }
  return <Screen>
    <Heading>Post a piece</Heading><Copy>{shop.title}</Copy>
    <Copy>The first line of your description is the name shown in Counter.</Copy>
    <TextInput accessibilityLabel="Piece description" placeholder="Describe your piece" multiline maxLength={4000} value={description} onChangeText={setDescription} editable={!busy && !saved} style={styles.input} />
    {photo && <Image source={{ uri: photo.thumbnailUri }} style={styles.image} accessibilityLabel="Selected piece photo" />}
    <Action title="Take a photo" disabled={busy || !!saved} onPress={() => void choose('camera')} />
    <Action title="Choose a photo" disabled={busy || !!saved} onPress={() => void choose('library')} />
    <Copy>One photo for now. A gallery of up to 10 photos is coming soon.</Copy>
    <Card><Copy>Scheduling — coming soon</Copy><Copy>Price editing is coming later.</Copy></Card>
    {error ? <Failure message={error} /> : null}
    {saved && <Notice>Your piece is saved. You can retry placing it without creating another draft.</Notice>}
    {busy && <Busy />}
    <Action title={saved ? 'Keep saved piece' : 'Save as draft'} disabled={busy || !photo || !description.trim()} onPress={() => void submit(false)} />
    <Action title={saved ? 'Retry place now' : 'Place now'} disabled={busy || !photo || !description.trim()} onPress={() => void submit(true)} />
  </Screen>;
}
