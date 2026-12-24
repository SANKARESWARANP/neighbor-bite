/** The side the person being reviewed was on. */
export type ReviewRole = 'PROVIDER' | 'RECEIVER';

export interface PendingReview {
  reservation_id: number;
  role: ReviewRole;
  other: { user_id: number; display_name: string; avatar_url: string | null };
  post: { food_post_id: number; title: string };
  quantity: number;
  quantity_unit: string;
  collected_at: string;
  review_by: string;
  tags: string[];
}

export interface ReviewItem {
  review_id: number;
  reservation_id: number;
  role: ReviewRole;
  rating: number;
  tags: string[];
  comment: string | null;
  created_at: string;
  updated_at: string | null;
  other: { user_id: number | null; display_name: string; avatar_url: string | null };
  post: { food_post_id: number; title: string } | null;
  hidden: boolean;
  can_edit: boolean;
}

export interface ReviewPage {
  items: ReviewItem[];
  page: number;
  total: number;
  total_pages: number;
}

export interface ReviewSummary {
  counts: { to_review: number; received: number; given: number };
  rating: {
    average: number | null;
    count: number;
    by_role: Record<ReviewRole, { average: number | null; count: number }>;
    distribution: { stars: number; count: number }[];
    top_tags: { tag: string; count: number }[];
  };
}

export interface ReviewInput {
  rating: number;
  tags: string[];
  comment: string | null;
}
