import type { LngLatBounds, StyleSpecification } from '@maplibre/maplibre-react-native';
import type { CommonsMapEntry } from './map';

// Interactive development preview only. Production hosting remains a separate choice.
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
export const OSM_TILE_IDENTITY = {
  id: 'crossroads-osm-user-agent',
  match: '^https://tile\\.openstreetmap\\.org/',
  name: 'User-Agent',
  value: 'CrossroadsMixtape/1.0 (+https://www.crossroads.place)',
};
export const OSM_PREVIEW_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

export function mapBounds(entries: CommonsMapEntry[]): LngLatBounds | null {
  if (!entries.length) return null;
  const lng = entries.map(row => row.point.longitude);
  const lat = entries.map(row => row.point.latitude);
  // Keep a usable neighbourhood view even when only one public destination loads.
  return [Math.min(...lng) - 0.004, Math.min(...lat) - 0.004,
    Math.max(...lng) + 0.004, Math.max(...lat) + 0.004];
}
