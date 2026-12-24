import api, { apiGet, apiPost } from '../../../../shared/utils/api/client';
import type { AdminUserDetail, AdminUserList, SuspensionReason, UserListParams } from '../types/adminUsers.types';

function listQuery(params: UserListParams) {
  const query = new URLSearchParams({ filter: params.filter, sort: params.sort });
  if (params.q) query.set('q', params.q);
  if (params.page > 1) query.set('page', String(params.page));
  return query;
}

export async function listAdminUsers(params: UserListParams, signal?: AbortSignal): Promise<AdminUserList> {
  const { data } = await api.get<{ data: AdminUserList }>(`/api/admin/users?${listQuery(params)}`, { signal });
  return data.data;
}

export async function getAdminUser(id: number): Promise<AdminUserDetail> {
  return (await apiGet<{ data: AdminUserDetail }>(`/api/admin/users/${id}`)).data;
}

/** Full email and phone. The server records every view in the audit log. */
export async function getAdminUserContact(id: number): Promise<{ email: string; phone: string | null }> {
  return (await apiGet<{ data: { email: string; phone: string | null } }>(`/api/admin/users/${id}/contact`)).data;
}

export async function suspendAdminUser(
  id: number,
  body: { reason: SuspensionReason; days: 7 | 30 | null; note: string | null },
): Promise<{ until: string | null; cancelled_reservations: number; cancelled_posts: number; notified: number }> {
  return (await apiPost<{ data: { until: string | null; cancelled_reservations: number; cancelled_posts: number; notified: number } }>(
    `/api/admin/users/${id}/suspend`,
    body,
  )).data;
}

export async function reactivateAdminUser(id: number, note: string | null) {
  await apiPost(`/api/admin/users/${id}/reactivate`, { note });
}

export async function warnAdminUser(id: number, message: string, note: string | null) {
  await apiPost(`/api/admin/users/${id}/warn`, { message, note });
}

/** Downloads the users matching the filters as CSV (full contact details; audit-logged). */
export async function downloadUsersCsv(params: UserListParams) {
  const { data } = await api.get<Blob>(`/api/admin/users/export?${listQuery({ ...params, page: 1 })}`, {
    responseType: 'blob',
  });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `neighborbite-users-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
