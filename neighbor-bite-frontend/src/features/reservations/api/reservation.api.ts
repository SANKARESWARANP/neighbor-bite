import { apiGet, apiPost } from '../../../shared/utils/api/client';
import type {
  CancelReason,
  PickupCode,
  ReservationDetails,
  ReservationList,
  ReservationTab,
} from '../types/reservation.types';

interface DataResponse<T> {
  message?: string;
  data: T;
}

export async function getMyReservations(tab: ReservationTab, page = 1): Promise<ReservationList> {
  const query = new URLSearchParams({ tab, limit: '10' });
  if (page > 1) query.set('page', String(page));
  return (await apiGet<DataResponse<ReservationList>>(`/api/reservations/mine?${query}`)).data;
}

export async function getReservation(id: number): Promise<ReservationDetails> {
  return (await apiGet<DataResponse<ReservationDetails>>(`/api/reservations/${id}`)).data;
}

/** Makes a new pickup code. The previous one (if any) stops working. */
export async function newPickupCode(id: number): Promise<PickupCode> {
  return (await apiPost<DataResponse<PickupCode>>(`/api/reservations/${id}/pickup-code`)).data;
}

export async function cancelReservation(id: number, reason: CancelReason | null): Promise<void> {
  await apiPost(`/api/reservations/${id}/cancel`, reason ? { reason } : undefined);
}
