import api, { apiGet, apiPost } from '../../../../shared/utils/api/client';
import type {
  AdminCancelReason,
  AdminReservationDetail,
  AdminReservationList,
  ReservationListParams,
} from '../types/adminReservations.types';

function listQuery(params: ReservationListParams) {
  const query = new URLSearchParams({
    filter: params.filter,
    period: params.period,
    // "Today" means the admin's day, not the server's.
    tz_offset: String(new Date().getTimezoneOffset()),
  });
  if (params.q) query.set('q', params.q);
  if (params.page > 1) query.set('page', String(params.page));
  return query;
}

export async function listAdminReservations(params: ReservationListParams, signal?: AbortSignal): Promise<AdminReservationList> {
  const { data } = await api.get<{ data: AdminReservationList }>(`/api/admin/reservations?${listQuery(params)}`, { signal });
  return data.data;
}

export async function getAdminReservation(id: number): Promise<AdminReservationDetail> {
  return (await apiGet<{ data: AdminReservationDetail }>(`/api/admin/reservations/${id}`)).data;
}

/** Can't be undone. The food goes back if the post is still open, and both people are told. */
export async function cancelAdminReservation(id: number, body: { reason: AdminCancelReason; note: string | null }) {
  await apiPost(`/api/admin/reservations/${id}/cancel`, body);
}

/** Downloads everything that matches the filters as CSV. The download itself is logged. */
export async function downloadReservationsCsv(params: ReservationListParams) {
  const { data } = await api.get<Blob>(`/api/admin/reservations/export?${listQuery({ ...params, page: 1 })}`, {
    responseType: 'blob',
  });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `neighborbite-reservations-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
