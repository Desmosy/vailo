import * as Location from 'expo-location';
import { useCallback, useState } from 'react';

import { addDays, today } from '@/lib/format';
import type { Place, RoutePack, Warning } from '@/lib/routePack';
import { climb, walkHours, type PlanDay } from '@/lib/trekPlan';
import type { Event } from '@/lib/types';

// Today, during the trek: which day it is, where the person is on the trail,
// what is left to tonight's Stop and what is next on the way. Everything here
// works from the Route Pack on the phone, so it works with no signal.

/** Past this, the person is "off the trail" rather than on it. */
const OFF_TRAIL_M = 400;

export type Here = { lat: number; lng: number; accuracy: number | null };

/** Day 1 is the start date. Null before the start and after the end. */
export function trekDay(event: Pick<Event, 'start_date' | 'end_date'>, on = today()): number | null {
  if (on < event.start_date || on > event.end_date) return null;
  let n = 1;
  while (addDays(event.start_date, n - 1) < on) n++;
  return n;
}

/** Today's walk: from the Trek Plan if the Host made one, otherwise the pack's suggested days. */
export type Leg = {
  day: number;
  of: number;
  kind: PlanDay['kind'];
  from: string;
  to: string;
  /** Where today starts and ends on the trail, in km. Null for days off it. */
  fromKm: number | null;
  toKm: number | null;
  km: number;
  up: number;
  down: number;
  hours: number;
  /** Tonight's Stop, if the group sleeps on the trail. */
  tonight: Place | null;
  warning?: string;
};

export function todaysLeg(pack: RoutePack, event: Event, day: number): Leg {
  const of = Math.round((Date.parse(event.end_date) - Date.parse(event.start_date)) / 86400000) + 1;
  const village = (name: string) => pack.places.find((p) => p.kind === 'village' && p.name === name) ?? null;
  const planned = event.plan_days?.days.find((d) => d.day === day);
  if (planned) {
    const a = village(planned.from);
    const b = village(planned.to);
    const onTrail = planned.kind === 'walk' || planned.kind === 'walk_in' || planned.kind === 'walk_out';
    const head = pack.places.filter((p) => p.kind === 'village').sort((x, y) => x.km - y.km)[0];
    return {
      day,
      of,
      kind: planned.kind,
      from: planned.from,
      to: planned.to,
      fromKm: onTrail ? (a?.km ?? head?.km ?? null) : null,
      toKm: onTrail ? (b?.km ?? head?.km ?? null) : null,
      km: planned.km,
      up: planned.up_m,
      down: planned.down_m,
      hours: planned.hours,
      tonight: planned.sleep ? village(planned.sleep.name) : null,
      warning: planned.warning,
    };
  }
  const st = pack.stages.find((s) => s.day === day);
  if (!st) return { day, of, kind: 'travel', from: '', to: '', fromKm: null, toKm: null, km: 0, up: 0, down: 0, hours: 0, tonight: null };
  return {
    day,
    of,
    kind: 'walk',
    from: st.from,
    to: st.to,
    fromKm: st.km_from,
    toKm: st.km_to,
    km: st.km,
    up: st.up_m,
    down: st.down_m,
    hours: st.hours[1],
    tonight: village(st.to),
    warning: st.warning,
  };
}

/** Metres between two points on the ground. */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

export type OnTrail = {
  /** The nearest point on the trail, in km along it. */
  km: number;
  ele: number;
  /** How far the person is from that point. */
  offM: number;
  /** The nearest village along the trail. */
  near: Place | null;
  /** For a Check-in: "near Deurali, 3,200 m" or "1.2 km off the trail near Bamboo". */
  label: string;
};

export function onTrail(pack: RoutePack, here: Here): OnTrail | null {
  if (!pack.profile.length) return null;
  let best = pack.profile[0];
  let bestM = Infinity;
  for (const p of pack.profile) {
    const m = metresBetween(here, { lat: p[3], lng: p[2] });
    if (m < bestM) {
      bestM = m;
      best = p;
    }
  }
  const villages = pack.places.filter((p) => p.kind === 'village');
  const near = villages.reduce<Place | null>((b, v) => (!b || Math.abs(v.km - best[0]) < Math.abs(b.km - best[0]) ? v : b), null);
  const ele = Math.round(best[1] / 10) * 10;
  const label =
    bestM > OFF_TRAIL_M
      ? `${(bestM / 1000).toFixed(1)} km off the trail${near ? ` near ${near.name}` : ''}`
      : `near ${near?.name ?? pack.name}, ${ele.toLocaleString('en-US')} m`;
  return { km: best[0], ele, offM: Math.round(bestM), near, label };
}

/** What is left of today's walk from a point on the trail. */
export function leftToday(pack: RoutePack, leg: Leg, km: number) {
  if (leg.fromKm == null || leg.toKm == null) return null;
  const lo = Math.min(leg.fromKm, leg.toKm);
  const hi = Math.max(leg.fromKm, leg.toKm);
  // Before today's start or past tonight's Stop: say so rather than guess.
  if (km < lo - 0.3 || km > hi + 0.3) return { outside: true as const };
  const dist = Math.round(Math.abs(leg.toKm - km) * 10) / 10;
  if (dist < 0.2) return { outside: false as const, arrived: true as const, km: 0, up: 0, down: 0, hours: 0 };
  const { up, down } = climb(pack, km, leg.toKm);
  return { outside: false as const, arrived: false as const, km: dist, up, down, hours: walkHours(dist, up, down) };
}

export type Ahead = { place: Place; inKm: number; warning: Warning | null };

/**
 * Hazards and permit checkpoints still ahead today, in walking order. From
 * where the person is if we know it, otherwise from where today starts.
 */
export function aheadToday(pack: RoutePack, leg: Leg, km: number | null): Ahead[] {
  if (leg.fromKm == null || leg.toKm == null) return [];
  const from = km ?? leg.fromKm;
  const up = leg.toKm >= leg.fromKm;
  return pack.places
    .filter((p) => p.kind === 'hazard' || p.kind === 'checkpoint')
    .filter((p) => (up ? p.km >= from - 0.05 && p.km <= leg.toKm! + 0.05 : p.km <= from + 0.05 && p.km >= leg.toKm! - 0.05))
    .map((p) => ({ place: p, inKm: Math.round(Math.abs(p.km - from) * 10) / 10, warning: pack.warnings.find((w) => w.place === p.id) ?? null }))
    .sort((a, b) => a.inKm - b.inKm);
}

/** Teahouses at tonight's Stop. */
export function teahousesAt(pack: RoutePack, stop: Place) {
  return pack.places.filter((p) => p.kind === 'teahouse' && p.near === stop.name);
}

/**
 * The phone's position, asked for only when the person presses a button.
 * GPS works without signal, so this works on the trail.
 */
export function useHere() {
  const [here, setHere] = useState<Here | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(async (): Promise<Here | null> => {
    setBusy(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setError('Location is off for Vailo. Turn it on in your settings to see where you are.');
        return null;
      }
      // A fresh fix can take a while in a gorge; fall back to the last one.
      const fix = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((r) => setTimeout(() => r(null), 15000)),
      ]);
      const pos = fix ?? (await Location.getLastKnownPositionAsync({ maxAge: 30 * 60 * 1000 }));
      if (!pos) {
        setError('Could not find you. Step into the open and try again.');
        return null;
      }
      const h = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy == null ? null : Math.round(pos.coords.accuracy) };
      setHere(h);
      return h;
    } catch {
      setError('Could not find you. Step into the open and try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { here, busy, error, locate };
}
