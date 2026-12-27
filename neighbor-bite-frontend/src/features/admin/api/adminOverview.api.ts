import api from '../../../shared/utils/api/client';

export interface DailyPickupPoint {
  date: string;
  pickups: number;
  portions: number;
}

export interface OverviewReportItem {
  report_id: number;
  code: string;
  target_type: string;
  reason: string;
  priority: string;
  status: string;
  created_at: string;
}

export interface AdminOverview {
  users: {
    total: number;
    active: number;
    suspended: number;
    new_7d: number;
  };
  foods: {
    total: number;
    live: number;
    hidden: number;
    posted_7d: number;
  };
  pickups: {
    active_reservations: number;
    completed_total: number;
    completed_7d: number;
    portions_saved: number;
    daily: DailyPickupPoint[];
  };
  reports: {
    open: number;
    under_review: number;
    urgent: number;
    queue: OverviewReportItem[];
  };
}

export async function getAdminOverview(signal?: AbortSignal): Promise<AdminOverview> {
  const { data } = await api.get<AdminOverview>('/api/admin/overview', { signal });
  return data;
}
