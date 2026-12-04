import type { FilterSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-react-native';

import { TEAHOUSE_ZOOM } from './routePack';

type SymbolLayout = SymbolLayerSpecification['layout'];
type SymbolPaint = SymbolLayerSpecification['paint'];

/**
 * The Route Pack map's layers, shared by the web map (maplibre-gl) and the
 * phone map (MapLibre Native) so both look the same. `color` is the trek's
 * region ink, as on its poster.
 */
export const INK = '#191613';

export function routeLayers(color: string) {
  const markerLayout: SymbolLayout = {
    'icon-image': ['get', 'kind'],
    // Marker images are 96 px, drawn at 32.
    'icon-size': 1 / 3,
    'icon-allow-overlap': true,
    // Markers don't push village names off the map.
    'icon-ignore-placement': true,
  };
  return {
    trailCasing: {
      id: 'trail-casing',
      type: 'line' as const,
      paint: { 'line-color': '#FFFFFF', 'line-width': 9 },
      layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    },
    trail: {
      id: 'trail',
      type: 'line' as const,
      paint: { 'line-color': color, 'line-width': 4.5 },
      layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    },
    villages: {
      id: 'villages',
      type: 'circle' as const,
      filter: ['==', ['get', 'kind'], 'village'] as FilterSpecification,
      paint: { 'circle-radius': 6, 'circle-color': INK, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 },
    },
    /** Permit checks, hazards, water, health posts, viewpoints: always shown. */
    markers: {
      id: 'markers',
      type: 'symbol' as const,
      filter: ['!', ['in', ['get', 'kind'], ['literal', ['village', 'teahouse']]]] as FilterSpecification,
      layout: markerLayout,
    },
    /** Teahouses, once zoomed in far enough to tell them apart. */
    teahouses: {
      id: 'teahouses',
      type: 'symbol' as const,
      minzoom: TEAHOUSE_ZOOM,
      filter: ['==', ['get', 'kind'], 'teahouse'] as FilterSpecification,
      layout: markerLayout,
    },
    selected: {
      id: 'selected',
      type: 'circle' as const,
      paint: { 'circle-radius': 21, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': INK, 'circle-stroke-width': 3 },
    },
    villageNames: {
      id: 'village-names',
      type: 'symbol' as const,
      filter: ['==', ['get', 'kind'], 'village'] as FilterSpecification,
      layout: {
        // Zoomed out: "Chhomrong / 18 teahouses". Zoomed in, the teahouses show themselves.
        'text-field': [
          'step',
          ['zoom'],
          ['format', ['get', 'name'], {}, '\n', {}, ['get', 'sub'], { 'font-scale': 0.78, 'text-font': ['literal', ['Noto Sans Regular']] }],
          TEAHOUSE_ZOOM,
          ['get', 'name'],
        ],
        'text-font': ['Noto Sans Bold'],
        'text-size': 13,
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': 0.95,
        'text-justify': 'auto',
      } as SymbolLayout,
      paint: { 'text-color': INK, 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.8 } as SymbolPaint,
    },
    cursor: {
      id: 'cursor',
      type: 'circle' as const,
      paint: { 'circle-radius': 7, 'circle-color': color, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 },
    },
  };
}

/** Filter that matches one place, or nothing. */
export const onlyPlace = (id: string | null): FilterSpecification => ['==', ['get', 'id'], id ?? ''];
