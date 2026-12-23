import type { PickupCode } from '../types/reservation.types';

// The server keeps only a hash of the code, so it can't send the same code
// twice. The shown code is kept for this browser tab, so a refresh doesn't
// replace it. It is removed when the reservation is cancelled.
const key = (reservationId: number) => `nb.pickup.${reservationId}`;

export function loadPickupCode(reservationId: number): PickupCode | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(reservationId)) ?? 'null') as PickupCode | null;
    return saved && new Date(saved.valid_until).getTime() > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

export function savePickupCode(reservationId: number, code: PickupCode | null) {
  if (code) sessionStorage.setItem(key(reservationId), JSON.stringify(code));
  else sessionStorage.removeItem(key(reservationId));
}
