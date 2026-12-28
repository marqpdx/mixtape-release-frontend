import { Component, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Image, Linking, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/AppNavigator';
import type { CameraRef } from '@maplibre/maplibre-react-native';
import { config } from '../../config/env';
import { useAuthStore } from '../../stores/authStore';
import { fetchCommonsMap, PORTLAND_REGION, type CommonsMapEntry } from '../../services/commons/map';
import { mapBounds, OSM_COPYRIGHT_URL, OSM_PREVIEW_STYLE, OSM_TILE_IDENTITY } from '../../services/commons/mapStyle';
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
  const { Map, Camera, Marker, TransformRequestManager } = require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
  const camera = useRef<CameraRef>(null);
  const [identified, setIdentified] = useState(false);
  const [ready, setReady] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { width, height } = useWindowDimensions();
  const bounds = mapBounds(entries);
  const boundsKey = bounds?.join(',');
  useEffect(() => {
    // Install identity before mounting a map that can request OSM tiles.
    const id = TransformRequestManager.addHeader(OSM_TILE_IDENTITY);
    setIdentified(true);
    return () => TransformRequestManager.removeHeader(id);
  }, [TransformRequestManager]);
  useEffect(() => {
    if (ready && bounds) camera.current?.fitBounds(bounds, {
      padding: { top: 135, right: 45, bottom: inset + 65, left: 45 }, duration: 0,
    });
  // Positions, viewport and the explicit Show all action control framing, not selected marker.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, boundsKey, width, height, inset, fitSignal]);
  return <>{identified && <Map key={attempt} style={StyleSheet.absoluteFillObject} mapStyle={OSM_PREVIEW_STYLE}
    onDidFinishLoadingStyle={() => setReady(true)} onDidFailLoadingMap={() => setTileError(true)}
    attributionPosition={{ bottom: inset + 8, left: 8 }} logo={false}
    accessibilityLabel="Crossroads Commons Portland map" testID="commons-map">
    <Camera ref={camera} initialViewState={{ center: [PORTLAND_REGION.longitude, PORTLAND_REGION.latitude], zoom: 10 }} />
    {entries.map(row => <Marker key={row.id} id={row.id} lngLat={[row.point.longitude, row.point.latitude]}
      accessibilityLabel={`Select ${row.title}`} testID={`commons-marker-${row.kind}`}
      onPress={() => onSelect(row.id)}>
      <View style={[mapStyles.marker, { backgroundColor: row.id === selected ? t.colors.action : t.colors.muted }]}>
        <Text style={mapStyles.markerText}>{row.kind === 'shop' ? 'S' : 'G'}</Text>
      </View>
    </Marker>)}
  </Map>}
    <View style={[mapStyles.attribution, { bottom: inset + 8 }]}>
      <Text accessibilityRole="link" onPress={() => void Linking.openURL(OSM_COPYRIGHT_URL).catch(() => {})}>© OpenStreetMap contributors</Text>
    </View>
    {tileError && <View style={[mapStyles.tileError, { bottom: inset + 44 }]}>
      <Failure message="Map imagery could not load. You can still open a place below." retry={() => { setTileError(false); setReady(false); setAttempt(value => value + 1); }} />
    </View>}
  </>;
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
  const nativeAvailable = Platform.OS === 'ios' || Platform.OS === 'android';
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
  marker: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  markerText: { color: '#ffffff', fontWeight: '700' },
  attribution: { position: 'absolute', right: 8, backgroundColor: t.colors.background, padding: 6, borderRadius: 4 },
  tileError: { position: 'absolute', width: '94%', maxWidth: 560, alignSelf: 'center', backgroundColor: t.colors.background, padding: t.space.small },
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
