import type * as MapLibre from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { T } from '@/components/ui';
import { MAP_STYLE, packGeoJSON } from '@/lib/routePack';
import { radius } from '@/theme';

import type { RouteMapProps } from './RouteMap';

/**
 * The Route Pack map on the web. maplibre-gl loads its worker through
 * import.meta.url, which Metro can't bundle, so the library comes from the CDN
 * at run time (same version as the typings in devDependencies).
 */
const VERSION = '6.18.0';
const CDN = `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist`;

let loading: Promise<typeof MapLibre> | null = null;
function loadMapLibre() {
  if (!loading) {
    if (!document.querySelector(`link[data-maplibre="${VERSION}"]`)) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = `${CDN}/maplibre-gl.css`;
      css.dataset.maplibre = VERSION;
      document.head.appendChild(css);
    }
    // Hidden from Metro so it doesn't try to bundle the URL.
    const dynamicImport = new Function('url', 'return import(url)') as (url: string) => Promise<typeof MapLibre>;
    loading = dynamicImport(`${CDN}/maplibre-gl.mjs`).catch((e) => {
      loading = null;
      throw e;
    });
  }
  return loading;
}

export function RouteMap({ pack, selected, onSelect, height }: RouteMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre.Map | null>(null);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    loadMapLibre()
      .then((ml) => {
        if (gone || !box.current) return;
        const geo = packGeoJSON(pack);
        const m = new ml.Map({
          container: box.current,
          style: MAP_STYLE,
          bounds: pack.bounds,
          // Extra room at the bottom for the map credits, so the first village isn't hidden.
          fitBoundsOptions: { padding: { top: 24, right: 24, bottom: 48, left: 24 } },
          attributionControl: { compact: true },
          cooperativeGestures: false,
        });
        map.current = m;
        m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
        m.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
        m.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');

        m.on('load', () => {
          m.addSource('trail', { type: 'geojson', data: geo.line });
          m.addSource('places', { type: 'geojson', data: geo.places });
          m.addLayer({ id: 'trail-casing', type: 'line', source: 'trail', paint: { 'line-color': '#FFFFFF', 'line-width': 7 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
          m.addLayer({ id: 'trail', type: 'line', source: 'trail', paint: { 'line-color': '#D9481F', 'line-width': 4 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
          m.addLayer({
            id: 'places',
            type: 'circle',
            source: 'places',
            paint: {
              'circle-color': ['get', 'color'],
              'circle-radius': ['case', ['==', ['get', 'major'], 1], 7, 5],
              'circle-stroke-color': '#FFFFFF',
              'circle-stroke-width': 2,
            },
          });
          m.addLayer({
            id: 'selected',
            type: 'circle',
            source: 'places',
            filter: ['==', ['get', 'id'], ''],
            paint: { 'circle-radius': 12, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#191613', 'circle-stroke-width': 3 },
          });
          m.addLayer({
            id: 'village-names',
            type: 'symbol',
            source: 'places',
            filter: ['==', ['get', 'major'], 1],
            layout: {
              'text-field': ['get', 'name'],
              'text-font': ['Noto Sans Bold'],
              'text-size': 13,
              // Let a label sit on any side, so neighbours like the two base camps both fit.
              'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
              'text-radial-offset': 0.9,
            },
            paint: { 'text-color': '#191613', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.6 },
          });
          m.on('click', 'places', (e) => {
            const id = e.features?.[0]?.properties?.id;
            if (typeof id === 'string') select.current(id);
          });
          m.on('mouseenter', 'places', () => (m.getCanvas().style.cursor = 'pointer'));
          m.on('mouseleave', 'places', () => (m.getCanvas().style.cursor = ''));
        });
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
  }, [pack]);

  // Show and fly to whatever was picked in the lists below.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => {
      m.setFilter('selected', ['==', ['get', 'id'], selected ?? '']);
      const p = selected ? pack.places.find((x) => x.id === selected) : null;
      if (p) m.flyTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), 14), duration: 800 });
    };
    if (m.getLayer('selected')) apply();
    else m.once('load', apply);
  }, [selected, pack]);

  if (failed) {
    return (
      <View style={{ height, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3EFE9' }}>
        <T tone="text2">The map needs a connection. The list below still works.</T>
      </View>
    );
  }
  return (
    <View style={{ height, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#F3EFE9' }}>
      <div ref={box} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}
