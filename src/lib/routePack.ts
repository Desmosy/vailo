import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from './supabase';

/**
 * Route Packs (slice 11, a trial). The content comes from the `route-pack`
 * edge function, which only gives the whole pack to people going on the Event.
 * A copy is kept on the device so it still opens with no signal.
 */

/** Routes that have a pack written. Keep in step with supabase/functions/route-pack. */
export const PACK_ROUTES = ['abc'];
export const hasPack = (routeKey: string | null | undefined) => !!routeKey && PACK_ROUTES.includes(routeKey);

/**
 * A quiet, pale base map so the trail and markers carry the colour. OpenFreeMap
 * while we build; our own Nepal tiles before anyone relies on it offline (ADR 0002).
 */
export const MAP_STYLE = process.env.EXPO_PUBLIC_MAP_STYLE || 'https://tiles.openfreemap.org/styles/positron';

/** Below this zoom, Teahouses are counted on their village instead of drawn one by one. */
export const TEAHOUSE_ZOOM = 13;

/** Marker images, one per kind of place (made by scripts/make-map-icons.mjs). */
export const MARKER_IMAGES = {
  teahouse: require('@/assets/map/teahouse.png'),
  checkpoint: require('@/assets/map/checkpoint.png'),
  hazard: require('@/assets/map/hazard.png'),
  water: require('@/assets/map/water.png'),
  health: require('@/assets/map/health.png'),
  viewpoint: require('@/assets/map/viewpoint.png'),
} as const;

export type PlaceKind = 'village' | 'teahouse' | 'checkpoint' | 'hazard' | 'water' | 'health' | 'viewpoint';

export type Place = {
  id: string;
  kind: PlaceKind;
  name: string;
  lng: number;
  lat: number;
  /** Kilometres along the trail from the start. */
  km: number;
  ele?: number;
  near?: string;
  phone?: string;
  note?: string;
  source: 'osm' | 'vailo';
  osm?: string;
  /** Teahouses: what Staff last heard on the phone. */
  stay?: Stay;
};

export type Stay = {
  season: 'open' | 'closed' | 'unknown';
  shower: boolean | null;
  charging: boolean | null;
  wifi: boolean | null;
  beds: number | null;
  /** When Staff last confirmed it by phone (YYYY-MM-DD). */
  confirmed: string | null;
};

/** "Open this season · shower · charging · no wifi · 24 beds". Empty when nothing is known. */
export function stayLine(stay: Stay | undefined) {
  if (!stay) return '';
  const parts: string[] = [];
  if (stay.season === 'open') parts.push('Open this season');
  if (stay.season === 'closed') parts.push('Closed this season');
  const has = (v: boolean | null, word: string) => {
    if (v === true) parts.push(word);
    if (v === false) parts.push(`no ${word}`);
  };
  has(stay.shower, 'hot shower');
  has(stay.charging, 'charging');
  has(stay.wifi, 'wifi');
  if (stay.beds) parts.push(`${stay.beds} beds`);
  return parts.join(' · ');
}

/** A Checked pack goes stale after a season. */
const SEASON_DAYS = 183;

/** Draft, Checked, or Checked but older than a season. */
export function checkState(pack: Pick<RoutePack, 'checked_on_trail'>, now = Date.now()): 'draft' | 'checked' | 'stale' {
  if (!pack.checked_on_trail) return 'draft';
  return now - Date.parse(pack.checked_on_trail) > SEASON_DAYS * 86400000 ? 'stale' : 'checked';
}

export type Stage = {
  day: number;
  from: string;
  to: string;
  km: number;
  up_m: number;
  down_m: number;
  hours: [number, number];
  sleep_m: number;
  /** Where the day starts and ends, in km along the trail (going down, km_to < km_from). */
  km_from: number;
  km_to: number;
  note: string;
  warning?: string;
};

export type Warning = { id: string; level: 'danger' | 'caution' | 'info'; title: string; body: string; place?: string };

export type RoutePack = {
  route: string;
  name: string;
  updated: string;
  /** When someone last walked it and checked the content. Null: a draft. */
  checked_on_trail: string | null;
  /** The reviewing Guide, only if they agreed to be named. */
  checked_by_guide?: string | null;
  /** A guide price for Porter Requests on this Route. */
  porters?: { usd_per_day: [number, number]; carry_kg: number; note: string };
  /** The way in this copy follows, and the ways the Route offers (Variants). */
  way?: { id: string | null; name: string; summary?: string };
  ways?: { id: string | null; name: string; summary?: string }[];
  summary: string;
  getting_there: string;
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
  line: [number, number][];
  /** Every 100 m along the trail: [km, metres, longitude, latitude]. */
  profile: [number, number, number, number][];
  places: Place[];
  stages: Stage[];
  warnings: Warning[];
  permits: { name: string; where: string }[];
  sources: string[];
};

export type RoutePackPreview = Pick<RoutePack, 'route' | 'name' | 'summary' | 'updated' | 'checked_on_trail' | 'warnings'> & {
  days: Pick<Stage, 'day' | 'from' | 'to'>[];
  teahouses: number;
  checkpoints: number;
};

export const KIND: Record<PlaceKind, { label: string; plural: string; color: string }> = {
  village: { label: 'Village', plural: 'Villages', color: '#191613' },
  teahouse: { label: 'Teahouse', plural: 'Teahouses', color: '#2F7A3B' },
  checkpoint: { label: 'Permit check', plural: 'Permit checks', color: '#2B63AD' },
  hazard: { label: 'Take care', plural: 'Take care', color: '#B5352A' },
  water: { label: 'Water', plural: 'Water', color: '#3B8FC4' },
  health: { label: 'Health post', plural: 'Health posts', color: '#D9481F' },
  viewpoint: { label: 'Worth a stop', plural: 'Worth a stop', color: '#8A6100' },
};

const FN = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/route-pack`;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY!;
/** Answers that mean "not for you", as opposed to "couldn't reach us". */
const REFUSED = [401, 403, 404];
const cacheKey = (eventId: string) => `vailo.routepack.${eventId}`;

async function get<T>(query: string): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`${FN}?${query}`, {
    headers: { apikey: KEY, authorization: `Bearer ${data.session?.access_token ?? KEY}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error ?? 'Could not load the Route Pack'), { status: res.status });
  return body as T;
}

/** What anyone can see: the days, counts, and the warnings. */
export function useRoutePackPreview(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['route-pack-preview', eventId],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => get<RoutePackPreview>(`event=${encodeURIComponent(eventId)}&preview=1`),
  });
}

/**
 * The whole pack, for people going. Falls back to the copy on the device when
 * there is no signal, and refreshes that copy whenever it loads.
 */
/**
 * The pack along the Event's way in. `way` asks for another way instead
 * ('main' or a Variant id), for the Trek Plan editor; that copy isn't saved
 * for offline use.
 */
export function useRoutePack(eventId: string, enabled: boolean, way?: string) {
  return useQuery({
    queryKey: ['route-pack', eventId, way ?? null],
    enabled,
    staleTime: 10 * 60_000,
    retry: (n, e) => !REFUSED.includes((e as { status?: number }).status ?? 0) && n < 1,
    queryFn: async () => {
      if (way) return { pack: await get<RoutePack>(`event=${encodeURIComponent(eventId)}&variant=${encodeURIComponent(way)}`), offline: false };
      try {
        const pack = await get<RoutePack>(`event=${encodeURIComponent(eventId)}`);
        AsyncStorage.setItem(cacheKey(eventId), JSON.stringify(pack)).catch(() => {});
        return { pack, offline: false };
      } catch (e) {
        // Refused (not going any more, pack switched off): don't show the old copy.
        // Anything else (no signal, a flaky teahouse wifi, a 5xx) falls back to it.
        if (REFUSED.includes((e as { status?: number }).status ?? 0)) {
          AsyncStorage.removeItem(cacheKey(eventId)).catch(() => {});
          throw e;
        }
        const saved = await AsyncStorage.getItem(cacheKey(eventId)).catch(() => null);
        if (saved) return { pack: JSON.parse(saved) as RoutePack, offline: true };
        throw e;
      }
    },
  });
}

/** For judging the trial. Staff and repeat opens aren't counted. */
export function recordRoutePackUse(eventId: string, kind: 'opened' | 'saved_offline') {
  supabase.rpc('record_route_pack_use', { p_event: eventId, p_kind: kind }).then(
    () => {},
    () => {},
  );
}

export type RoutePackTrialRow = {
  event_id: string;
  title: string;
  route_key: string;
  start_date: string;
  going: number;
  opened: number;
  saved_offline: number;
  /** Stay Requests the Host sent (any outcome). */
  stay_requests: number;
  porter_requests: number;
};

export function useRoutePackTrial(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'route-pack-trial'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('route_pack_trial');
      if (error) throw new Error(error.message);
      return data as RoutePackTrialRow[];
    },
  });
}

export function useSetRoutePack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { eventId: string; on: boolean }) => {
      const { error } = await supabase.rpc('set_route_pack', { p_event: v.eventId, p_on: v.on });
      if (error) throw new Error(error.message);
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['staff'] });
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['event', v.eventId] });
    },
  });
}

/** The pack as GeoJSON for the map: the trail line and one point per place. */
export function packGeoJSON(pack: RoutePack) {
  const teahouses = new Map<string, number>();
  for (const p of pack.places) if (p.kind === 'teahouse' && p.near) teahouses.set(p.near, (teahouses.get(p.near) ?? 0) + 1);
  return {
    line: {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: pack.line },
    },
    places: {
      type: 'FeatureCollection' as const,
      features: pack.places.map((p) => {
        const n = p.kind === 'village' ? (teahouses.get(p.name) ?? 0) : 0;
        return {
          type: 'Feature' as const,
          id: p.id,
          properties: {
            id: p.id,
            kind: p.kind,
            name: p.name,
            // Shown under a village's name when zoomed out, instead of its teahouse markers.
            sub: n ? `${n} teahouse${n === 1 ? '' : 's'}` : '',
          },
          geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
        };
      }),
    },
  };
}

/** The point on the trail at a given km, for the height chart's cursor. */
export function pointAt(pack: RoutePack, km: number): [number, number] | null {
  const p = pack.profile;
  if (!p.length) return null;
  let best = p[0];
  for (const x of p) if (Math.abs(x[0] - km) < Math.abs(best[0] - km)) best = x;
  return [best[2], best[3]];
}

// ---------------------------------------------------------------------------
// Staff: Teahouses, Stops and the Checked review (ADR 0003)
// ---------------------------------------------------------------------------

export type StaffStop = { route_key: string; id: string; name: string; ele: number | null; km: number; /** Null: the main way. */ variant: string | null };
export type StaffTeahouse = {
  id: string;
  route_key: string;
  stop_id: string;
  name: string;
  km: number | null;
  phone: string | null;
  note: string | null;
  season: Stay['season'];
  shower: boolean | null;
  charging: boolean | null;
  wifi: boolean | null;
  beds: number | null;
  confirmed_at: string | null;
  updated_at: string;
};
export type RouteCheck = { route_key: string; checked_at: string; guide_id: string; guide_credited: boolean };

/** One Route's Stops, Teahouses and Checked review, for the Staff editor. */
export function useStaffRoute(route: string, enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'route', route],
    enabled,
    queryFn: async () => {
      const [stops, teahouses, check] = await Promise.all([
        supabase.from('route_stops').select('route_key, id, name, ele, km, variant').eq('route_key', route).order('variant', { nullsFirst: true }).order('km'),
        supabase
          .from('teahouses')
          .select('id, route_key, stop_id, name, km, phone, note, season, shower, charging, wifi, beds, confirmed_at, updated_at')
          .eq('route_key', route)
          .order('name'),
        supabase.from('route_pack_checks').select('route_key, checked_at, guide_id, guide_credited').eq('route_key', route).maybeSingle(),
      ]);
      for (const r of [stops, teahouses, check]) if (r.error) throw new Error(r.error.message);
      return {
        stops: (stops.data ?? []) as StaffStop[],
        teahouses: (teahouses.data ?? []) as StaffTeahouse[],
        check: (check.data ?? null) as RouteCheck | null,
      };
    },
  });
}

export type TeahousePatch = Partial<Pick<StaffTeahouse, 'name' | 'phone' | 'note' | 'season' | 'shower' | 'charging' | 'wifi' | 'beds' | 'confirmed_at'>>;

export function useSaveTeahouse(route: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; patch: TeahousePatch }) => {
      const { error } = await supabase.from('teahouses').update(v.patch).eq('id', v.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff', 'route', route] }),
  });
}

/** A Teahouse Staff heard about that isn't on the map yet. */
export function useAddTeahouse(route: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { stopId: string; name: string; phone: string }) => {
      const { error } = await supabase.from('teahouses').insert({ route_key: route, stop_id: v.stopId, name: v.name.trim(), phone: v.phone.trim() || null });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff', 'route', route] }),
  });
}

export function useVerifiedGuides(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'verified-guides'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('guides').select('id, name, licence_number').eq('licence_status', 'verified').order('name');
      if (error) throw new Error(error.message);
      return data as { id: string; name: string; licence_number: string }[];
    },
  });
}

export function useMarkChecked(route: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { guideId: string; credited: boolean } | null) => {
      const { error } = v
        ? await supabase.rpc('mark_route_pack_checked', { p_route: route, p_guide: v.guideId, p_credited: v.credited })
        : await supabase.rpc('unmark_route_pack_checked', { p_route: route });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });
}
