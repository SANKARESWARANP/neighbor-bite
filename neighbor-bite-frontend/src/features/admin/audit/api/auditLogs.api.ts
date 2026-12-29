import api from '../../../../shared/utils/api/client';

export interface AuditLogItem {
  audit_log_id: number;
  at: string;
  action: string;
  /** Null for automatic actions and people who aren't logged in */
  actor: { user_id: number; display_name: string; avatar_url: string | null; role: 'USER' | 'ADMIN' } | null;
  entity_type: string | null;
  entity_id: number | null;
  /** The user's name or the food's title */
  entity_name: string | null;
  /** Partly hidden */
  ip: string | null;
  details: Record<string, unknown> | null;
}

export interface AuditLogList {
  items: AuditLogItem[];
  has_more: boolean;
}

export interface AuditFilters {
  q?: string;
  area?: string;
  actor?: string;
  days?: string;
}

/** Newest first. before: the last entry already shown. */
export async function listAuditLogs(filters: AuditFilters, before?: number, signal?: AbortSignal): Promise<AuditLogList> {
  const { data } = await api.get<{ data: AuditLogList }>('/api/admin/audit-logs', {
    params: { ...filters, before },
    signal,
  });
  return data.data;
}

/** Downloads everything that matches as CSV, with full IP addresses. The download itself is logged. */
export async function downloadAuditCsv(filters: AuditFilters) {
  const { data } = await api.get<Blob>('/api/admin/audit-logs/export', { params: filters, responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `neighborbite-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
