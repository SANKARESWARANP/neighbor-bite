export type ReportTab = 'open' | 'in_review' | 'resolved';
export type ReportPriority = 'URGENT' | 'HIGH' | 'NORMAL';
export type ReportStatus = 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
export type ReportTarget = 'FOOD' | 'USER' | 'REVIEW';
export type ReportAction = 'DISMISS' | 'WARN' | 'REMOVE_LISTING' | 'SUSPEND' | 'HIDE_REVIEW' | 'RESOLVE';

export interface AdminReportRow {
  report_id: number;
  code: string;
  target_type: ReportTarget;
  reason: string;
  reason_label: string;
  illness: boolean;
  priority: ReportPriority;
  status: ReportStatus;
  subject: string;
  reporter: { user_id: number; display_name: string } | null;
  assigned_admin: { user_id: number; display_name: string } | null;
  auto_hidden: boolean;
  created_at: string;
  resolved_at: string | null;
  resolution: string | null;
}

export interface AdminReportList {
  items: AdminReportRow[];
  counts: { open: number; in_review: number; resolved: number; urgent: number };
  average_resolution_minutes: number | null;
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ReportListParams {
  tab: ReportTab;
  priority: ReportPriority | null;
  post: number | null;
  page: number;
}

export interface AdminReportDetail {
  report_id: number;
  code: string;
  target_type: ReportTarget;
  reason: string;
  reason_label: string;
  illness: boolean;
  auto_hidden: boolean;
  priority: ReportPriority;
  status: ReportStatus;
  description: string;
  created_at: string;
  resolved_at: string | null;
  resolution: string | null;
  resolution_note: string | null;
  assigned_admin: { user_id: number; display_name: string } | null;
  reporter: { user_id: number; display_name: string; avatar_url: string | null } | null;
  reservation: { reservation_id: number; status: string; quantity: number; verified_at: string | null; created_at: string } | null;
  food: {
    food_post_id: number;
    title: string;
    status: string;
    moderation: 'HIDDEN' | 'REMOVED' | null;
    category: string | null;
    is_vegetarian: boolean;
    prepared_at: string | null;
    available_until: string;
    created_at: string;
    quantities: { total: number; reserved: number; collected: number };
    quantity_unit: string;
    cover_image_url: string | null;
  } | null;
  review: { review_id: number; rating: number; tags: string[]; comment: string | null; created_at: string; hidden: boolean } | null;
  person: {
    user_id: number;
    display_name: string;
    avatar_url: string | null;
    status: string;
    is_admin: boolean;
    joined: string;
    donations: number;
    rating: number | null;
    review_count: number;
    earlier_reports: { total: number; open: number; dismissed: number; actioned: number };
  } | null;
  images: string[];
  events: { type: string; note: string | null; by: string | null; at: string }[];
  actions: {
    dismiss: boolean;
    resolve: boolean;
    warn: boolean;
    suspend: boolean;
    remove_listing: boolean;
    hide_review: boolean;
    reopen: boolean;
  };
}
