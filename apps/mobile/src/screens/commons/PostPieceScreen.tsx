import { useEffect, useRef, useState } from 'react';
import { Alert, Image, TextInput } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { usePreventRemove } from '@react-navigation/native';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { useAuthStore } from '../../stores/authStore';
import { commonsKeys, createPieceDraft, fetchPiece, findCatalogPiece, makerError, placePieceNow, reschedulePiece, schedulePiece, updatePiece, uploadPhoto } from '../../services/commons/commonsApi';
import { discardPhoto, pickPiecePhoto } from '../../services/commons/photos';
import { localSchedule, localTime } from '../../services/commons/schedule';
import type { GalleryImage, ImageInput, MakerLeaf, PlacementSummary, PreparedPhoto } from '../../services/commons/types';
import { Action, Busy, Card, Copy, Failure, Heading, Notice, Screen, styles } from './ui';

type EditorPhoto = { key: string; existing?: GalleryImage; local?: PreparedPhoto; receipt: Partial<ImageInput> };
export default function PostPieceScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsPost'>) {
  const { shop, leafId } = route.params;
  const accountId = useAuthStore(state => state.user?.id);
  const client = useQueryClient();
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<EditorPhoto[]>([]);
  const [when, setWhen] = useState('');
  const [pending, setPending] = useState<PlacementSummary[]>([]);
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const mounted = useRef(true);
  const heldPhotos = useRef<PreparedPhoto[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<MakerLeaf | null>(null);
  const flight = useRef(false);
  const [done, setDone] = useState(false);
  const existing = useQuery({ queryKey: commonsKeys.piece(accountId, shop.slug, leafId), enabled: !!leafId && !!accountId,
    refetchOnMount: 'always',
    queryFn: async () => ({ leaf: await fetchPiece(leafId!), catalog: await findCatalogPiece(shop.slug, leafId!) }) });
  useEffect(() => {
    // Cached data can predate the last save; initialize only after this mount reads successfully.
    if (initialized || !existing.data || !existing.isFetchedAfterMount || existing.error) return;
    setInitialized(true);
    const { leaf, catalog } = existing.data;
    setDescription(leaf.body_text);
    setPhotos((leaf.images ?? []).map(image => ({ key: image.image_file, existing: image, receipt: {} })));
    const scheduled = catalog.placements.filter(row => row.status === 'scheduled' && !row.appeared_at);
    setPending(scheduled);
    if (scheduled.length === 1) { setScheduleId(scheduled[0].id); setWhen(localTime(scheduled[0].scheduled_for)); }
  }, [initialized, existing.data, existing.isFetchedAfterMount, existing.error]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; heldPhotos.current.forEach(photo => void discardPhoto(photo)); }; }, []);
  usePreventRemove(!done && (busy || dirty), ({ data }) => {
    if (busy) return;
    Alert.alert('Leave this piece?', saved ? 'The saved piece remains in Counter. Unsaved changes will be discarded.' : 'Your unsaved changes will be discarded.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => { if (done) navigation.goBack(); }, [done, navigation]);
  async function choose(source: 'camera' | 'library') {
    if (flight.current || photos.length >= 10) return;
    flight.current = true; setBusy(true); setError('');
    try {
      const next = await pickPiecePhoto(source);
      if (!mounted.current) { if (next) await discardPhoto(next); return; }
      if (next) {
        heldPhotos.current.push(next);
        setPhotos(current => [...current, { key: next.uri, local: next, receipt: {} }]); setDirty(true);
      }
    } catch (error) { setError(makerError(error)); }
    finally { flight.current = false; if (mounted.current) setBusy(false); }
  }
  function move(index: number, delta: number) {
    const next = [...photos]; [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setPhotos(next); setDirty(true);
  }
  async function submit(mode: 'save' | 'place' | 'schedule') {
    if (flight.current || !description.trim() || !accountId || (!leafId && !photos.length)) return;
    flight.current = true; setBusy(true); setError('');
    try {
      const at = mode === 'schedule' ? localSchedule(when) : null;
      if (mode === 'schedule' && pending.length > 1 && !scheduleId) throw new Error('Choose the scheduled appearance to move.');
      let leaf = saved;
      if (!leaf) {
        const images: ImageInput[] = [];
        for (const photo of photos) {
          if (photo.existing) images.push({ image_file: photo.existing.image_file, thumbnail_file: photo.existing.thumbnail_file, shared: photo.existing.shared });
          else if (photo.local) images.push(await uploadPhoto(photo.local, photo.receipt));
        }
        leaf = leafId ? await updatePiece(leafId, description.trim(), images) : await createPieceDraft(shop.id, description.trim(), images);
        setSaved(leaf);
      }
      if (mode === 'place') await placePieceNow(leaf.id, shop.id);
      if (at) {
        if (scheduleId) await reschedulePiece(scheduleId, at);
        else await schedulePiece(leaf.id, shop, at);
      }
      setDirty(false); setDone(true);
    } catch (error) { setError(makerError(error)); }
    finally {
      if (leafId) void client.invalidateQueries({ queryKey: commonsKeys.piece(accountId, shop.slug, leafId) });
      void client.invalidateQueries({ queryKey: commonsKeys.catalog(accountId, shop.slug) });
      void client.invalidateQueries({ queryKey: commonsKeys.shopfront(shop.slug) });
      flight.current = false; if (mounted.current) setBusy(false);
    }
  }
  const locked = busy || !!saved;
  const canSubmit = !!description.trim() && (photos.length > 0 || !!leafId) && (!leafId || initialized);
  const placed = existing.data?.catalog.state === 'placed';
  return <Screen>
    <Heading>{leafId ? 'Edit piece' : 'Post a piece'}</Heading><Copy>{shop.title}</Copy>
    {leafId && !initialized && !existing.error && <Busy />}
    {existing.error && <Failure message={makerError(existing.error)} retry={() => void existing.refetch()} />}
    {(!leafId || initialized) && <>
      <Copy>The first line of your description is the name shown in Counter.</Copy>
      <TextInput accessibilityLabel="Piece description" placeholder="Describe your piece" multiline maxLength={4000} value={description} onChangeText={text => { setDescription(text); setDirty(true); }} editable={!locked} style={styles.input} />
      {photos.map((photo, index) => <Card key={photo.key}>
        <Copy>Photo {index + 1} of {photos.length}{photo.existing?.shared === false ? ' — private' : ''}</Copy>
        <Image source={{ uri: photo.local?.thumbnailUri || photo.existing?.thumbnail_url || photo.existing?.image_url || '' }} style={styles.image} accessibilityLabel={`Selected photo ${index + 1}`} />
        <Action title={`Move photo ${index + 1} left`} disabled={locked || index === 0} onPress={() => move(index, -1)} />
        <Action title={`Move photo ${index + 1} right`} disabled={locked || index === photos.length - 1} onPress={() => move(index, 1)} />
        <Action title={`Remove photo ${index + 1}`} disabled={locked} onPress={() => { setPhotos(current => current.filter(row => row.key !== photo.key)); setDirty(true); }} />
      </Card>)}
      <Action title="Take a photo" disabled={locked || photos.length >= 10} onPress={() => void choose('camera')} />
      <Action title="Choose a photo" disabled={locked || photos.length >= 10} onPress={() => void choose('library')} />
      <Copy>Up to 10 photos. The first shared photo is the Shopfront cover.</Copy>
      <Card><Copy>Price editing is coming later.</Copy></Card>
      {error ? <Failure message={error} /> : null}
      {saved && <Notice>Your piece is saved. Retry placement or scheduling without creating another draft.</Notice>}
      {busy && <Busy />}
      <Action title={saved ? 'Keep saved piece' : leafId ? 'Save changes' : 'Save as draft'} disabled={busy || !canSubmit} onPress={() => void submit('save')} />
      {!placed && pending.length === 0 && <Action title={saved ? 'Retry place now' : 'Place now'} disabled={busy || !canSubmit} onPress={() => void submit('place')} />}
      {(!placed || pending.length > 0) && <>
        <Heading>{pending.length ? 'Reschedule' : 'Schedule'}</Heading>
        <Copy>Use device time: YYYY-MM-DD HH:mm. Your device timezone is {Intl.DateTimeFormat().resolvedOptions().timeZone}.</Copy>
        {pending.length > 1 && pending.map(row => <Action key={row.id} title={`Move appearance: ${localTime(row.scheduled_for)}${scheduleId === row.id ? ' (selected)' : ''}`} disabled={busy} onPress={() => { setScheduleId(row.id); setWhen(localTime(row.scheduled_for)); setDirty(true); }} />)}
        <TextInput accessibilityLabel="Scheduled date and time" placeholder="2027-01-05 14:30" value={when} onChangeText={text => { setWhen(text); setDirty(true); }} editable={!busy} style={styles.input} />
        <Action title={pending.length ? 'Save new time' : 'Schedule piece'} disabled={busy || !canSubmit || !when.trim()} onPress={() => void submit('schedule')} />
      </>}
    </>}
  </Screen>;
}
