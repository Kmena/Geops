import type { TrackLayerVisibility } from './GpsTrackLayers.js';

export const DEFAULT_MAP_LAYERS: TrackLayerVisibility = {
  track: true,
  points: false,
  direction: true,
  endpoints: true,
  latest: true,
  clients: true,
  geozones: false,
  names: false,
  planned: true,
};

const VERSION = 1;
export function mapPreferenceKey(userId: string): string {
  return `geops.map.layers.v${VERSION}.${userId}`;
}

export function readMapPreferences(userId?: string): TrackLayerVisibility {
  if (!userId || typeof localStorage === 'undefined') return { ...DEFAULT_MAP_LAYERS };
  try {
    const raw = localStorage.getItem(mapPreferenceKey(userId));
    if (!raw) return { ...DEFAULT_MAP_LAYERS };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return { ...DEFAULT_MAP_LAYERS };
    const record = value as Record<string, unknown>;
    const result = { ...DEFAULT_MAP_LAYERS };
    for (const key of Object.keys(result) as Array<keyof TrackLayerVisibility>) {
      if (typeof record[key] === 'boolean') result[key] = record[key];
    }
    return result;
  } catch {
    return { ...DEFAULT_MAP_LAYERS };
  }
}

export function saveMapPreferences(userId: string | undefined, value: TrackLayerVisibility): void {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(mapPreferenceKey(userId), JSON.stringify(value));
  } catch {
    // Storage denial does not affect the active map.
  }
}

export function clearMapPreferences(userId?: string): void {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(mapPreferenceKey(userId));
  } catch {
    /* keep defaults in memory */
  }
}
