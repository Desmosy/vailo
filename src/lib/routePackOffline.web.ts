import type { RoutePack } from './routePack';

/** The web can't keep a map for use with no signal; the phone app can. */
export const canSaveOffline = false;

export async function offlineState(_route: string): Promise<'none' | 'partial' | 'saved'> {
  return 'none';
}

export async function saveOffline(_pack: RoutePack, _onProgress: (percent: number) => void): Promise<void> {
  throw new Error('Save the map from the Vailo phone app.');
}

export async function removeOffline(_route: string) {}
