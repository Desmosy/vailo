import { Camera, GeoJSONSource, Images, Layer, Map, UserLocation, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useQuietStyle } from '@/lib/mapStyle';
import { onlyPlace, routeLayers } from '@/lib/routeMapLayers';
import { MAP_STYLE, MARKER_IMAGES, packGeoJSON, type RoutePack } from '@/lib/routePack';

export type RouteMapProps = {
  pack: RoutePack;
  /** The trek's region ink, as on its poster. */
  color: string;
  /** The place picked in the lists, outlined and flown to. */
  selected: string | null;
  onSelect: (id: string) => void;
  /** A point on the trail from the height chart, or null. */
  cursor: [number, number] | null;
  /** Room to leave clear, e.g. under the pull-up sheet on phones. */
  padding?: { bottom: number };
  style?: StyleProp<ViewStyle>;
};

const EMPTY = { type: 'FeatureCollection' as const, features: [] };

/**
 * The Route Pack map on phones (MapLibre Native). Works offline once the
 * route's area is saved (see lib/routePackOffline). Needs a development build;
 * it does not run in Expo Go.
 */
export function RouteMap({ pack, color, selected, onSelect, cursor, padding, style }: RouteMapProps) {
  const camera = useRef<CameraRef>(null);
  const geo = useMemo(() => packGeoJSON(pack), [pack]);
  const L = useMemo(() => routeLayers(color), [color]);
  const bottom = padding?.bottom ?? 0;
  const names = useMemo(() => pack.places.filter((p) => p.kind === 'village').map((p) => p.name), [pack]);
  const quiet = useQuietStyle(names);

  useEffect(() => {
    const p = selected ? pack.places.find((x) => x.id === selected) : null;
    if (p) camera.current?.flyTo({ center: [p.lng, p.lat], zoom: p.kind === 'teahouse' ? 16 : 14, duration: 800, padding: { top: 0, right: 0, left: 0, bottom } });
    // Only when the pick changes, not when the sheet moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, pack]);

  const press = (e: { nativeEvent: { features: GeoJSON.Feature[] } }) => {
    const id = e.nativeEvent.features[0]?.properties?.id;
    if (typeof id === 'string') onSelect(id);
  };

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#F1EFEA' }, style]}>
      <Map style={{ flex: 1 }} mapStyle={quiet ?? MAP_STYLE} logo={false} attribution>
        <Camera ref={camera} initialViewState={{ bounds: pack.bounds, padding: { top: 32, right: 32, bottom: 48 + bottom, left: 32 } }} />
        <Images images={MARKER_IMAGES} />
        <GeoJSONSource id="trail" data={geo.line}>
          <Layer {...L.trailCasing} />
          <Layer {...L.trail} />
        </GeoJSONSource>
        <GeoJSONSource id="places" data={geo.places} onPress={press}>
          <Layer {...L.villages} />
          <Layer {...L.teahouses} />
          <Layer {...L.markers} />
          <Layer {...L.selected} filter={onlyPlace(selected)} />
          <Layer {...L.villageNames} />
        </GeoJSONSource>
        <GeoJSONSource
          id="cursor"
          data={cursor ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: cursor } } : EMPTY}>
          <Layer {...L.cursor} />
        </GeoJSONSource>
        {/* GPS works without signal, so people can see where they are on the saved map. */}
        <UserLocation />
      </Map>
    </View>
  );
}
