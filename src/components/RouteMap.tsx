import { Camera, GeoJSONSource, Layer, Map, UserLocation, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';

import { MAP_STYLE, packGeoJSON, type RoutePack } from '@/lib/routePack';
import { radius } from '@/theme';

export type RouteMapProps = {
  pack: RoutePack;
  /** The place picked in the lists, outlined and flown to. */
  selected: string | null;
  onSelect: (id: string) => void;
  height: number;
};

/**
 * The Route Pack map on phones (MapLibre Native). Works offline once the
 * route's area is saved (see lib/routePackOffline). Needs a development build;
 * it does not run in Expo Go.
 */
export function RouteMap({ pack, selected, onSelect, height }: RouteMapProps) {
  const camera = useRef<CameraRef>(null);
  const geo = useMemo(() => packGeoJSON(pack), [pack]);

  useEffect(() => {
    const p = selected ? pack.places.find((x) => x.id === selected) : null;
    if (p) camera.current?.flyTo({ center: [p.lng, p.lat], zoom: 14, duration: 800 });
  }, [selected, pack]);

  return (
    <View style={{ height, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#F3EFE9' }}>
      <Map style={{ flex: 1 }} mapStyle={MAP_STYLE} logo={false} attribution>
        <Camera ref={camera} initialViewState={{ bounds: pack.bounds, padding: { top: 24, right: 24, bottom: 48, left: 24 } }} />
        <GeoJSONSource id="trail" data={geo.line}>
          <Layer id="trail-casing" type="line" paint={{ 'line-color': '#FFFFFF', 'line-width': 7 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
          <Layer id="trail" type="line" paint={{ 'line-color': '#D9481F', 'line-width': 4 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
        </GeoJSONSource>
        <GeoJSONSource
          id="places"
          data={geo.places}
          onPress={(e) => {
            const id = e.nativeEvent.features[0]?.properties?.id;
            if (typeof id === 'string') onSelect(id);
          }}>
          <Layer
            id="places"
            type="circle"
            paint={{
              'circle-color': ['get', 'color'],
              'circle-radius': ['case', ['==', ['get', 'major'], 1], 7, 5],
              'circle-stroke-color': '#FFFFFF',
              'circle-stroke-width': 2,
            }}
          />
          <Layer
            id="selected"
            type="circle"
            filter={['==', ['get', 'id'], selected ?? '']}
            paint={{ 'circle-radius': 12, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#191613', 'circle-stroke-width': 3 }}
          />
          <Layer
            id="village-names"
            type="symbol"
            filter={['==', ['get', 'major'], 1]}
            layout={{ 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9 }}
            paint={{ 'text-color': '#191613', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.6 }}
          />
        </GeoJSONSource>
        {/* GPS works without signal, so people can see where they are on the saved map. */}
        <UserLocation />
      </Map>
    </View>
  );
}
