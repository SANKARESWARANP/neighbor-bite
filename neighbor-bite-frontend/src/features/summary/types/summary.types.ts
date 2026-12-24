import type { PostStatus, ReservationStatus } from '../../food/types/food.types';

export type StatsPeriod = '6m' | 'year' | 'all';

/** One month of a chart: "2026-11" and its value. */
export interface MonthValue {
  month: string;
  value: number;
}

/** GET /api/me/stats/donations: the viewer as a provider, for posts created in the period. */
export interface DonationStats {
  period: StatsPeriod;
  totals: {
    posts: number;
    /** null for "all time" */
    previous_posts: number | null;
    shared: number;
    collected: number;
    not_collected: { cancelled: number; expired: number; open: number };
    people_helped: number;
    rating: number | null;
    review_count: number;
  };
  /** Units collected per month. */
  monthly: MonthValue[];
  /** Units collected per category, largest first. */
  by_category: { name: string; value: number }[];
  recent: {
    food_post_id: number;
    title: string;
    is_vegetarian: boolean;
    status: PostStatus;
    quantity_unit: string;
    shared: number;
    collected: number;
    receivers: number;
    closed_at: string;
  }[];
}

/** GET /api/me/stats/collections: the viewer as a receiver, for reservations made in the period. */
export interface CollectionStats {
  period: StatsPeriod;
  totals: {
    reservations: number;
    active: number;
    collected: number;
    collected_units: number;
    cancelled: { by_you: number; by_provider: number; with_post: number; by_team: number };
    missed: number;
    /** Collected ÷ (collected + missed), in %; null until there's one of either. */
    reliability: number | null;
  };
  /** Pickups per month. */
  monthly: MonthValue[];
  recent: {
    reservation_id: number;
    title: string;
    quantity: number;
    quantity_unit: string;
    provider: string;
    status: ReservationStatus;
    at: string;
    verified_method: 'OTP' | 'QR' | null;
  }[];
}
