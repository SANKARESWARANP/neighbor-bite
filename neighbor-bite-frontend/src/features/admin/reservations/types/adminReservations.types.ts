export type ReservationStatus =
  | 'ACTIVE'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'CANCELLED_BY_RECEIVER'
  | 'CANCELLED_BY_PROVIDER'
  | 'CANCELLED_BY_POST'
  | 'CANCELLED_BY_ADMIN';

export type ReservationFilter = 'all' | ReservationStatus;
export type ReservationPeriod = 'all' | 'today' | '7d' | '30d';
export type AdminCancelReason = 'SUSPICIOUS_ACTIVITY' | 'RULES_BROKEN' | 'ON_REQUEST' | 'OTHER';

export interface ReservationPerson {
  user_id: number;
  display_name: string;
  status: string;
}

export interface AdminReservationRow {
  reservation_id: number;
  status: ReservationStatus;
  quantity: number;
  food: {
    food_post_id: number;
    title: string;
    is_vegetarian: boolean;
    quantity_unit: string;
    status: string;
    moderation: 'HIDDEN' | 'REMOVED' | null;
  };
  receiver: ReservationPerson;
  provider: ReservationPerson;
  created_at: string;
  expires_at: string;
  verified_at: string | null;
  verified_method: 'OTP' | 'QR' | null;
}

export interface AdminReservationList {
  items: AdminReservationRow[];
  counts: Record<ReservationFilter, number>;
  /** Today's numbers; they don't follow the filters */
  summary: {
    active: number;
    completed_today: number;
    expired_today: number;
    cancelled_today: { total: number; by_receiver: number; by_provider: number; by_post: number; by_admin: number };
    /** Over the last 7 days; null when nothing was collected */
    avg_pickup_minutes: number | null;
  };
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ReservationListParams {
  q: string;
  filter: ReservationFilter;
  period: ReservationPeriod;
  page: number;
}

export interface ReservationHistoryEntry {
  action: string;
  at: string;
  by: string | null;
  details: Record<string, unknown> | null;
}

export interface AdminReservationDetail extends AdminReservationRow {
  /** Newest first, without the moment it was reserved (that's created_at) */
  history: ReservationHistoryEntry[];
  reports: { report_id: number; category: string; priority: string; status: string; created_at: string }[];
  can_cancel: boolean;
}
