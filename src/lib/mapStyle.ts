import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { useEffect, useState } from 'react';

import { MAP_STYLE } from './routePack';

/**
 * The base map, quietened for a Route Pack: its own labels for hamlets, and for
 * any place the pack labels itself, are dropped so names don't appear twice
 * ("Deurali" next to "DEURALI (3200)"). Bigger places like Ghandruk stay.
 * Falls back to the plain style URL when the style can't be fetched (offline:
 * the saved offline map has that one).
 */
const cache = new Map<string, Promise<StyleSpecification | string>>();

async function quiet(names: string[]): Promise<StyleSpecification | string> {
  try {
    const res = await fetch(MAP_STYLE);
    if (!res.ok) return MAP_STYLE;
    const style = (await res.json()) as StyleSpecification;
    const notOurs = ['!', ['in', ['get', 'name'], ['literal', names]]];
    const notSmall = ['!', ['in', ['get', 'class'], ['literal', ['hamlet', 'isolated_dwelling']]]];
    style.layers = style.layers.map((l) => {
      if (l.type !== 'symbol' || l['source-layer'] !== 'place') return l;
      const extra = l.id === 'label_other' ? [notOurs, notSmall] : [notOurs];
      return { ...l, filter: ['all', ...(l.filter ? [l.filter] : []), ...extra] } as typeof l;
    });
    return style;
  } catch {
    return MAP_STYLE;
  }
}

export function useQuietStyle(names: string[]): StyleSpecification | string | null {
  const key = names.join('|');
  const [style, setStyle] = useState<StyleSpecification | string | null>(null);
  useEffect(() => {
    let live = true;
    if (!cache.has(key)) cache.set(key, quiet(key.split('|')));
    cache.get(key)!.then((s) => live && setStyle(s));
    return () => {
      live = false;
    };
  }, [key]);
  return style;
}
