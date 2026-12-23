export interface Coords {
  latitude: number;
  longitude: number;
}

// The device location the user chose on Find food. It is kept for this browser
// tab only (never saved to the profile), so opening a post and coming back keeps it.
const COORDS_KEY = 'nb.feed.coords';

export function loadCoords(): Coords | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(COORDS_KEY) ?? 'null');
    return typeof saved?.latitude === 'number' && typeof saved?.longitude === 'number' ? saved : null;
  } catch {
    return null;
  }
}

export function saveCoords(coords: Coords | null) {
  if (coords) sessionStorage.setItem(COORDS_KEY, JSON.stringify(coords));
  else sessionStorage.removeItem(COORDS_KEY);
}
