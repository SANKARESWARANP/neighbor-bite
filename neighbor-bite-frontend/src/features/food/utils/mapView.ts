import type { MapBounds, MapItem } from '../types/food.types';

export const STATUS_LABELS: Record<MapItem['status'], string> = {
  AVAILABLE: 'Available',
  PARTIALLY_RESERVED: 'Partly reserved',
  FULLY_RESERVED: 'Fully reserved',
};

/** A map position to restore, e.g. when coming back from a post's page. */
export interface SavedView {
  center: [number, number];
  zoom: number;
}

/** The last map position and the location and radius it was for. */
export interface SavedMapState {
  key: string;
  bounds: MapBounds;
  view: SavedView;
}

// Kept for this browser tab only, like the device location.
const MAP_KEY = 'nb.feed.map';

export function loadMapState(key: string): SavedMapState | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(MAP_KEY) ?? 'null') as SavedMapState | null;
    return saved?.key === key && saved.bounds && saved.view ? saved : null;
  } catch {
    return null;
  }
}

export function saveMapState(state: SavedMapState) {
  sessionStorage.setItem(MAP_KEY, JSON.stringify(state));
}

/** Same area, to 4 decimals (about 10 m), so tiny moves don't refetch. */
export function sameBounds(a: MapBounds | null, b: MapBounds | null) {
  if (!a || !b) return a === b;
  const round = (n: number) => n.toFixed(4);
  return (
    round(a.min_lng) === round(b.min_lng) &&
    round(a.min_lat) === round(b.min_lat) &&
    round(a.max_lng) === round(b.max_lng) &&
    round(a.max_lat) === round(b.max_lat)
  );
}
