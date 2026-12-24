export type ReportTarget = 'FOOD' | 'USER' | 'REVIEW';
export type ReportStatus = 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';

export interface ReportContext {
  kind: ReportTarget;
  reasons: { value: string; label: string; target: ReportTarget }[];
  already_reported: Partial<Record<ReportTarget, { report_id: number; code: string; status: ReportStatus } | null>>;
  illness_question: boolean;
  collected: boolean;
  food: { food_post_id: number; title: string; category: string | null; created_at: string; cover_image_url: string | null } | null;
  person: { user_id: number; display_name: string; avatar_url: string | null } | null;
  reservation: { reservation_id: number; status: string; quantity: number } | null;
  review: { review_id: number; rating: number; comment: string | null; created_at: string } | null;
  can_hide_provider: boolean;
  provider_hidden: boolean;
}

export interface ReportRef {
  food?: number;
  reservation?: number;
  review?: number;
}

export interface MyReport {
  report_id: number;
  code: string;
  target_type: ReportTarget;
  subject: string;
  reason: string;
  reason_label: string;
  status: ReportStatus;
  created_at: string;
}

export interface ReportResult {
  report_id: number;
  code: string;
  priority: 'URGENT' | 'HIGH' | 'NORMAL';
  listing_hidden: boolean;
}

export interface HiddenProvider {
  user_id: number;
  display_name: string;
  avatar_url: string | null;
  hidden_at: string;
}
