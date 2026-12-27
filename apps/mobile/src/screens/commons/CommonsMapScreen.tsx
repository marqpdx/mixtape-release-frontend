import { Component, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Image, Linking, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import type MapViewType from 'react-native-maps';
import { config } from '../../config/env';
import { useAuthStore } from '../../stores/authStore';
import { fetchCommonsMap, PORTLAND_REGION, type CommonsMapEntry } from '../../services/commons/map';
import { makerError } from '../../services/commons/commonsApi';
import { makerTheme as t } from './theme';
import { Action, Busy, Copy, Failure, Heading, Notice } from './ui';

class MapBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <View style={mapStyles.fallback}><Copy>The map could not be displayed. You can still open a place below.</Copy></View> : this.props.children; }
}
function MapCanvas({ entries, selected, onSelect, inset, fitSignal }: {
  entries: CommonsMapEntry[]; selected?: string; onSelect: (id: string) => void; inset: number; fitSignal: number;
}) {
  // Loading here keeps native maps outside the ordinary production Notebook path.
  const { default: MapView, Marker } = require('react-native-maps') as typeof import('react-native-maps');
  const map = useRef<MapViewType>(null);
  const [ready, setReady] = useState(false);
  const { width, height } = useWindowDimensions();
  const coordinates = entries.map(row => row.point);
  const boundsKey = coordinates.map(point => `${point.latitude},${point.longitude}`).join(';');
  useEffect(() => {
    if (ready && coordinates.length) map.current?.fitToCoordinates(coordinates, {
      edgePadding: { top: 135, right: 45, bottom: inset + 30, left: 45 }, animated: false,
    });
  // Positions, viewport and the explicit Show all action control framing, not selected marker.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, boundsKey, width, height, inset, fitSignal]);
  return <MapView ref={map} style={StyleSheet.absoluteFillObject} initialRegion={PORTLAND_REGION}
    onMapReady={() => setReady(true)} showsUserLocation={false} showsMyLocationButton={false}
    accessibilityLabel="Crossroads Commons Portland map" testID="commons-map">
    {entries.map(row => <Marker key={row.id} coordinate={row.point} title={row.title}
      description={row.kind === 'group' ? 'Portland-based; approximate area, no fixed address' : row.address || 'Shopfront'}
      identifier={row.id} accessibilityLabel={`Select ${row.title}`} testID={`commons-marker-${row.kind}`}
      pinColor={row.id === selected ? t.colors.action : t.colors.muted} onPress={() => onSelect(row.id)} />)}
  </MapView>;
}
export default function CommonsMapScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'CommonsExplore'>) {
  const authenticated = useAuthStore(state => state.isAuthenticated);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inset, setInset] = useState(285);
  const [fitSignal, setFitSignal] = useState(0);
  const [linkError, setLinkError] = useState('');
  const query = useQuery({ queryKey: ['commons', 'map-preview', config.apiUrl, config.commonsMapShopSlug, config.commonsMapGroupSlug, config.commonsPublicWebBaseUrl], queryFn: fetchCommonsMap });
  const entries = query.data?.entries ?? [];
  const selected = entries.find(row => row.id === selectedId) ?? entries[0];
  const nativeAvailable = Platform.OS === 'ios' || (Platform.OS === 'android' && config.androidMapsConfigured);
  async function open() {
    if (!selected) return;
    setLinkError('');
    if (selected.kind === 'shop') navigation.navigate('CommonsShopfront', { shop: selected.shop });
    else try { await Linking.openURL(selected.publicUrl); } catch { setLinkError('The Group’s public home could not be opened. Please try again.'); }
  }
  return <SafeAreaView style={mapStyles.root} edges={['bottom']}>
    {nativeAvailable ? <MapBoundary><MapCanvas entries={entries} selected={selected?.id} onSelect={id => { setSelectedId(id); setLinkError(''); }} inset={inset} fitSignal={fitSignal} /></MapBoundary>
      : <View style={mapStyles.fallback}><Copy>The map is not available on this device yet. You can still open a place below.</Copy></View>}
    <View style={mapStyles.toolbar}>
      <Heading>Crossroads Commons</Heading><Copy>Portland · local map preview</Copy>
      <View style={mapStyles.actions}>
        <Action title="Show all places" disabled={!entries.length} onPress={() => setFitSignal(value => value + 1)} />
        <Action title={authenticated ? 'Notebook' : 'Sign in'} onPress={() => navigation.navigate(authenticated ? 'MainTabs' : 'Login')} />
      </View>
    </View>
    <View style={mapStyles.sheet} onLayout={event => setInset(event.nativeEvent.layout.height)}>
      <ScrollView style={mapStyles.sheetScroll} contentContainerStyle={mapStyles.sheetContent} keyboardShouldPersistTaps="handled">
        {query.isLoading && <Busy />}
        {query.error && <Failure message={makerError(query.error)} retry={() => void query.refetch()} />}
        {query.data?.errors.map((error, i) => <Failure key={i} message={error} retry={() => void query.refetch()} />)}
        {!query.isLoading && !query.error && !entries.length && <Copy>No public places to show yet.</Copy>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={mapStyles.choices}>
          {entries.map(row => <Action key={row.id} title={row.title} onPress={() => { setSelectedId(row.id); setLinkError(''); }} />)}
        </ScrollView>
        {selected && <>
          <Text style={mapStyles.kind}>{selected.kind === 'shop' ? 'Shopfront' : 'Group · approximate area'}</Text>
          <Heading>{selected.title}</Heading>
          {selected.image && <Image source={{ uri: selected.image }} style={mapStyles.photo} accessibilityLabel={`${selected.title} preview`} />}
          {!!selected.summary && <Copy>{selected.summary}</Copy>}
          {selected.kind === 'group' ? <Notice>Portland-based, no fixed address. Shown near Elk Rock Island as an area marker, not a street address.</Notice>
            : selected.address && <Copy>{selected.address}</Copy>}
          {!!linkError && <Failure message={linkError} />}
          <Action title={selected.kind === 'shop' ? 'Open Shopfront' : 'Open Group home'} onPress={() => void open()} />
        </>}
      </ScrollView>
    </View>
  </SafeAreaView>;
}
const mapStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: t.colors.background },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: t.space.large },
  toolbar: { position: 'absolute', top: t.space.small, width: '94%',
    maxWidth: 560, alignSelf: 'center', backgroundColor: t.colors.background, padding: t.space.small, borderRadius: 8, borderWidth: 1, borderColor: t.colors.border },
  actions: { flexDirection: 'row', gap: t.space.medium, flexWrap: 'wrap' },
  sheet: { position: 'absolute', bottom: 0, width: '100%', maxWidth: 560, height: '36%', minHeight: 250, maxHeight: 420, alignSelf: 'center',
    backgroundColor: t.colors.background, borderWidth: 1, borderColor: t.colors.border, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  sheetScroll: { flex: 1 },
  sheetContent: { padding: t.space.medium, paddingBottom: t.space.large },
  choices: { gap: t.space.small },
  kind: { color: t.colors.muted, fontSize: t.type.small },
  photo: { height: 100, width: '100%', resizeMode: 'cover', marginVertical: t.space.small },
});
