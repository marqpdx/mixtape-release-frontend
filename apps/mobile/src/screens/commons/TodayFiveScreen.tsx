import { useRef, useState } from 'react';
import { Alert, TextInput } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import { useAuthStore } from '../../stores/authStore';
import { useMakerCatalog } from '../../hooks/useMakerCatalog';
import { commonsKeys, makerError, schedulePiece } from '../../services/commons/commonsApi';
import { localSchedule, localTime } from '../../services/commons/schedule';
import { pieceLabel, type CatalogLeaf } from '../../services/commons/types';
import { Action, Busy, Card, Copy, Failure, Heading, Notice, Screen, styles } from './ui';

interface Pick { leaf: CatalogLeaf; when: string }
export default function TodayFiveScreen({ route, navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsToday'>) {
  const { shop } = route.params;
  const accountId = useAuthStore(state => state.user?.id);
  const client = useQueryClient();
  const catalog = useMakerCatalog(accountId, shop.slug);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  usePreventRemove(busy || picks.length > 0, ({ data }) => {
    if (busy) return;
    Alert.alert('Leave Today’s 5?', 'Unsaved selections will be discarded. Confirmed schedules remain in Counter.', [
      { text: 'Keep planning', style: 'cancel' }, { text: 'Leave', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  function move(index: number, delta: number) {
    const next = [...picks]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; setPicks(next);
  }
  async function save() {
    if (flight.current || !picks.length) return;
    let times: string[];
    try {
      times = picks.map(row => localSchedule(row.when));
      if (times.some((time, i) => i > 0 && Date.parse(time) <= Date.parse(times[i - 1]))) throw new Error('Choose increasing times in the order shown.');
    } catch (error) { setError(makerError(error)); return; }
    flight.current = true; setBusy(true); setError(''); setMessage('');
    let confirmed = 0;
    try {
      for (let i = 0; i < picks.length; i++) {
        await schedulePiece(picks[i].leaf.id, shop, times[i]);
        confirmed++;
        setPicks(current => current.filter(row => row.leaf.id !== picks[i].leaf.id));
      }
      setMessage(`${confirmed} piece${confirmed === 1 ? '' : 's'} scheduled.`);
    } catch (error) {
      setError(`${confirmed} confirmed; remaining pieces have not been confirmed. ${makerError(error)}`);
    } finally {
      void client.invalidateQueries({ queryKey: commonsKeys.catalog(accountId, shop.slug) });
      void client.invalidateQueries({ queryKey: commonsKeys.shopfront(shop.slug) });
      flight.current = false; setBusy(false);
    }
  }
  return <Screen>
    <Heading>Today’s 5</Heading><Copy>{shop.title}</Copy>
    <Copy>Pick up to five pieces, put them in order, and set their times. Followers choose a daily limit, five by default. You can post more pieces through Counter.</Copy>
    <Copy>Times use your device timezone: {Intl.DateTimeFormat().resolvedOptions().timeZone}. Use YYYY-MM-DD HH:mm; choose future times, today or later.</Copy>
    {error ? <Failure message={error} /> : null}{message ? <Notice>{message}</Notice> : null}
    {busy && <Busy />}
    <Heading>Selected: {picks.length} of 5</Heading>
    {picks.map((row, index) => <Card key={row.leaf.id}>
      <Heading>{index + 1}. {pieceLabel(row.leaf.body_text)}</Heading>
      <TextInput accessibilityLabel={`Time for ${pieceLabel(row.leaf.body_text)}`} placeholder="2027-01-05 14:30" value={row.when} editable={!busy} onChangeText={when => setPicks(current => current.map(pick => pick.leaf.id === row.leaf.id ? { ...pick, when } : pick))} style={styles.input} />
      <Action title={`Move selection ${index + 1} up`} disabled={busy || index === 0} onPress={() => move(index, -1)} />
      <Action title={`Move selection ${index + 1} down`} disabled={busy || index === picks.length - 1} onPress={() => move(index, 1)} />
      <Action title={`Remove selection ${index + 1}`} disabled={busy} onPress={() => setPicks(current => current.filter(pick => pick.leaf.id !== row.leaf.id))} />
    </Card>)}
    <Action title="Save selected times" disabled={busy || !picks.length} onPress={() => void save()} />
    <Heading>Available pieces</Heading>
    {catalog.isLoading && <Busy />}
    {catalog.error && <Failure message={makerError(catalog.error)} retry={() => void catalog.refetch()} />}
    {!catalog.isLoading && !catalog.error && !catalog.pieces.some(row => row.state !== 'placed') && <Copy>No drafts or scheduled pieces on this page.</Copy>}
    {catalog.pieces.filter(row => row.state !== 'placed' && !picks.some(pick => pick.leaf.id === row.id)).map(leaf => <Action key={leaf.id} title={`Select: ${pieceLabel(leaf.body_text)}`} disabled={busy || picks.length >= 5} onPress={() => setPicks(current => [...current, { leaf, when: localTime(leaf.placements.find(row => row.status === 'scheduled' && !row.appeared_at)?.scheduled_for ?? null) }])} />)}
    {catalog.hasNextPage && <Action title="Load more pieces" disabled={busy || catalog.isFetchingNextPage} onPress={() => void catalog.fetchNextPage()} />}
  </Screen>;
}
