import { LocationManager, OfflineManager } from '@maplibre/maplibre-react-native';

import { MAP_STYLE, type RoutePack } from './routePack';

/**
 * Saving a Route's map for use with no signal (phones). The web version is
 * routePackOffline.web.ts. OpenFreeMap allows offline downloads of up to 3,000
 * tiles and 50 MB each, started by the person; zoom 9 to 14 over one Route is
 * far below that. Vector tiles stop at zoom 14 and stay sharp when zoomed in.
 */
export const canSaveOffline = true;

const packName = (route: string) => `vailo-route-${route}`;

export async function offlineState(route: string): Promise<'none' | 'partial' | 'saved'> {
  const packs = await OfflineManager.getPacks();
  const p = packs.find((x) => (x.metadata as { name?: string } | undefined)?.name === packName(route));
  if (!p) return 'none';
  const s = await p.status();
  return s.state === 'complete' ? 'saved' : 'partial';
}

export async function saveOffline(pack: RoutePack, onProgress: (percent: number) => void): Promise<void> {
  // Ask for location now, while there is signal and time to read the prompt.
  LocationManager.requestPermissions().catch(() => {});
  const name = packName(pack.route);
  const old = (await OfflineManager.getPacks()).find((x) => (x.metadata as { name?: string } | undefined)?.name === name);
  if (old) await OfflineManager.deletePack(old.id);
  await new Promise<void>((resolve, reject) => {
    OfflineManager.createPack(
      { mapStyle: MAP_STYLE, bounds: pack.bounds, minZoom: 9, maxZoom: 14, metadata: { name } },
      (_pack, status) => {
        onProgress(Math.round(status.percentage));
        if (status.state === 'complete') resolve();
      },
      (_pack, error) => reject(new Error(error.message)),
    ).catch(reject);
  });
}

export async function removeOffline(route: string) {
  const p = (await OfflineManager.getPacks()).find((x) => (x.metadata as { name?: string } | undefined)?.name === packName(route));
  if (p) await OfflineManager.deletePack(p.id);
}
