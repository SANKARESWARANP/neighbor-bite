import api, { apiGet, apiPatch, apiPost } from '../../../../shared/utils/api/client';
import type { RemoveReason } from '../../foods/types/adminFoods.types';
import type { SuspensionReason } from '../../users/types/adminUsers.types';
import type { AdminReportDetail, AdminReportList, ReportAction, ReportListParams } from '../types/adminReports.types';

export async function listAdminReports(params: ReportListParams, signal?: AbortSignal): Promise<AdminReportList> {
  const query = new URLSearchParams({ tab: params.tab });
  if (params.priority) query.set('priority', params.priority);
  if (params.post) query.set('post', String(params.post));
  if (params.page > 1) query.set('page', String(params.page));
  const { data } = await api.get<{ data: AdminReportList }>(`/api/admin/reports?${query}`, { signal });
  return data.data;
}

export async function getAdminReport(id: number): Promise<AdminReportDetail> {
  return (await apiGet<{ data: AdminReportDetail }>(`/api/admin/reports/${id}`)).data;
}

export async function updateAdminReport(id: number, body: { status?: 'OPEN' | 'UNDER_REVIEW'; assign?: 'me' | null; note?: string }) {
  await apiPatch(`/api/admin/reports/${id}`, body);
}

export interface ActionBody {
  type: ReportAction;
  note: string | null;
  message?: string;
  remove_reason?: RemoveReason;
  alert_collected?: boolean;
  suspend_reason?: SuspensionReason;
  suspend_days?: 7 | 30 | null;
}

export async function actOnAdminReport(id: number, body: ActionBody): Promise<{ status: string; resolution: string; effects: Record<string, unknown> }> {
  return (await apiPost<{ data: { status: string; resolution: string; effects: Record<string, unknown> } }>(`/api/admin/reports/${id}/actions`, body)).data;
}
