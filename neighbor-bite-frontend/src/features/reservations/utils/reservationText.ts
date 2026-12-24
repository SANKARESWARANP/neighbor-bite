import type { ReservationPickup, ReservationSummary } from '../types/reservation.types';

/** "RSV-000123": a short reference that's easy to read out at pickup. */
export function reservationRef(id: number) {
  return `RSV-${String(id).padStart(6, '0')}`;
}

export function mapsUrl(pickup: ReservationPickup) {
  return pickup.exact
    ? `https://www.google.com/maps/search/?api=1&query=${pickup.latitude},${pickup.longitude}`
    : null;
}

export function shortDate(value: string) {
  return new Date(value).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** The one-line explanation under a finished reservation. */
export function outcomeText(reservation: ReservationSummary) {
  switch (reservation.status) {
    case 'COMPLETED':
      return `Collected ${shortDate(reservation.verified_at ?? reservation.updated_at)}${
        reservation.verified_method ? ` · ${reservation.verified_method}` : ''
      }`;
    case 'CANCELLED_BY_RECEIVER':
      return `Cancelled by you · ${shortDate(reservation.updated_at)}`;
    case 'CANCELLED_BY_PROVIDER':
      return `Cancelled by the provider · ${shortDate(reservation.updated_at)}`;
    case 'CANCELLED_BY_POST':
      return `The provider cancelled the whole post · ${shortDate(reservation.updated_at)}`;
    case 'CANCELLED_BY_ADMIN':
      return `Cancelled by the NeighborBite team · ${shortDate(reservation.updated_at)}`;
    case 'EXPIRED':
      return `Not collected · deadline passed ${shortDate(reservation.expires_at)}`;
    default:
      return `Collect before ${shortDate(reservation.expires_at)}`;
  }
}
