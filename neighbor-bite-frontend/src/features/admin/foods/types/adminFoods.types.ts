import type { FoodPostStatus } from '../../../../shared/common-components/StatusBadge/StatusBadge';

export type PostModeration = 'HIDDEN' | 'REMOVED';
export type PostFilter = 'all' | FoodPostStatus | 'flagged' | 'hidden' | 'removed';
export type RemoveReason = 'UNSAFE_ILLNESS' | 'ALLERGEN_MISREPRESENTED' | 'FRAUDULENT' | 'POLICY_VIOLATION';

export interface PostFlag {
  code: 'OVER_LIMIT' | 'REPORTED' | 'URGENT_REPORT';
  text: string;
}

export interface Quantities {
  total: number;
  available: number;
  reserved: number;
  collected: number;
}

export interface AdminFoodRow {
  food_post_id: number;
  title: string;
  is_vegetarian: boolean;
  status: FoodPostStatus;
  moderation: PostModeration | null;
  category: { food_category_id: number; name: string } | null;
  city: string | null;
  provider: { user_id: number; display_name: string; status: string };
  quantities: Quantities;
  quantity_unit: string;
  available_until: string;
  created_at: string;
  reports: { total: number; open: number; urgent: number };
  flags: PostFlag[];
}

export type PostCounts = Record<PostFilter, number>;

export interface AdminFoodList {
  items: AdminFoodRow[];
  counts: PostCounts;
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface FoodListParams {
  q: string;
  filter: PostFilter;
  page: number;
}

export interface AdminFoodDetail {
  food_post_id: number;
  title: string;
  description: string | null;
  ingredients: string | null;
  is_vegetarian: boolean;
  status: FoodPostStatus;
  moderation: PostModeration | null;
  moderation_reason: string | null;
  moderated_at: string | null;
  category: { name: string; max_shelf_life_hours: number | null } | null;
  allergens: string[];
  images: string[];
  provider: { user_id: number; display_name: string; status: string; is_admin: boolean };
  pickup: { label: string | null; address_line: string; city: string } | null;
  quantities: Quantities;
  quantity_unit: string;
  prepared_at: string | null;
  available_until: string;
  created_at: string;
  flags: PostFlag[];
  reservations: {
    reservation_id: number;
    receiver: { user_id: number; display_name: string } | null;
    quantity: number;
    status: string;
    created_at: string;
    verified_at: string | null;
  }[];
  reports: { report_id: number; category: string; priority: string; status: string; created_at: string; reporter: string }[];
  history: { action: string; at: string; by: string | null; details: Record<string, unknown> | null }[];
  can_hide: boolean;
  can_unhide: boolean;
  can_remove: boolean;
  impact: { active_reservations: number; collected_by: number; is_open: boolean };
}

export interface RemoveResult {
  status: FoodPostStatus;
  cancelled_reservations: number;
  alerted: number;
  emailed: number;
  provider_suspended: boolean;
  provider_note: string | null;
}
