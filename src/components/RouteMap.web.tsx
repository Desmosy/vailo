import { Asset } from 'expo-asset';
import type * as MapLibre from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { T } from '@/components/ui';
import { useQuietStyle } from '@/lib/mapStyle';
import { onlyPlace, routeLayers } from '@/lib/routeMapLayers';
import { MARKER_IMAGES, packGeoJSON } from '@/lib/routePack';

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

const EMPTY = { type: 'FeatureCollection' as const, features: [] };

export function RouteMap({ pack, color, selected, onSelect, cursor, padding, style }: RouteMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre.Map | null>(null);
  const ready = useRef(false);
  const applySelected = useRef(() => {});
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);
  const [failed, setFailed] = useState(false);
  // Only for the first view of the trail; moving the sheet later shouldn't rebuild the map.
  const bottom = useRef(padding?.bottom ?? 0);
  // The sheet's current height, so places are centred in the part of the map you can see.
  const sheet = useRef(padding?.bottom ?? 0);
  useEffect(() => {
    sheet.current = padding?.bottom ?? 0;
  }, [padding?.bottom]);
  const names = pack.places.filter((p) => p.kind === 'village').map((p) => p.name);
  const baseStyle = useQuietStyle(names);

  useEffect(() => {
    if (!baseStyle) return;
    let gone = false;
    ready.current = false;
    loadMapLibre()
      .then((ml) => {
        if (gone || !box.current) return;
        const geo = packGeoJSON(pack);
        const L = routeLayers(color);
        const m = new ml.Map({
          container: box.current,
          style: baseStyle as MapLibre.StyleSpecification | string,
          bounds: pack.bounds,
          // Extra room at the bottom for the credits, and for the sheet on phones.
          fitBoundsOptions: { padding: { top: 32, right: 32, bottom: 48 + bottom.current, left: 32 } },
          attributionControl: { compact: true },
        });
        map.current = m;
        m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
        m.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
        m.addControl(new ml.ScaleControl({ unit: 'metric' }), 'top-left');

        m.on('load', async () => {
          await Promise.all(
            Object.entries(MARKER_IMAGES).map(async ([kind, mod]) => {
              const img = await m.loadImage(Asset.fromModule(mod).uri);
              if (!m.hasImage(kind)) m.addImage(kind, img.data);
            }),
          );
          if (gone) return;
          m.addSource('trail', { type: 'geojson', data: geo.line });
          m.addSource('places', { type: 'geojson', data: geo.places });
          m.addSource('cursor', { type: 'geojson', data: EMPTY });
          const add = (l: object, source: string) => m.addLayer({ ...l, source } as MapLibre.AddLayerObject);
          add(L.trailCasing, 'trail');
          add(L.trail, 'trail');
          add(L.villages, 'places');
          add(L.teahouses, 'places');
          add(L.markers, 'places');
          add({ ...L.selected, filter: onlyPlace(null) }, 'places');
          add(L.villageNames, 'places');
          add(L.cursor, 'cursor');
          for (const id of ['villages', 'teahouses', 'markers']) {
            m.on('click', id, (e) => {
              const pid = e.features?.[0]?.properties?.id;
              if (typeof pid === 'string') select.current(pid);
            });
            m.on('mouseenter', id, () => (m.getCanvas().style.cursor = 'pointer'));
            m.on('mouseleave', id, () => (m.getCanvas().style.cursor = ''));
          }
          ready.current = true;
          applySelected.current();
        });
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
  }, [pack, color, baseStyle]);

  // Outline and fly to whatever was picked in the lists (once the map is ready).
  useEffect(() => {
    applySelected.current = () => {
      const m = map.current;
      if (!m || !ready.current) return;
      m.setFilter('selected', onlyPlace(selected));
      const p = selected ? pack.places.find((x) => x.id === selected) : null;
      if (p) m.flyTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), p.kind === 'teahouse' ? 16 : 14), duration: 800, padding: { top: 0, right: 0, left: 0, bottom: sheet.current } });
    };
    applySelected.current();
  }, [selected, pack]);

  // The height chart's cursor.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    const src = m.getSource('cursor') as MapLibre.GeoJSONSource | undefined;
    src?.setData(cursor ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: cursor } } : EMPTY);
  }, [cursor]);

  if (failed) {
    return (
      <View style={[{ alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1EFEA', padding: 24 }, style]}>
        <T tone="text2" style={{ textAlign: 'center' }}>
          The map needs a connection. The lists still work.
        </T>
      </View>
    );
  }
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#F1EFEA' }, style]}>
      <div ref={box} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}
