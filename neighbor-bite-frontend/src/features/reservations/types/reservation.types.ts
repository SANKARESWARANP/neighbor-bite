import type { Allergen, ReservationStatus } from '../../food/types/food.types';

export type { ReservationStatus };
export type ReservationTab = 'active' | 'completed' | 'cancelled' | 'expired';

export type CancelReason = 'CANT_MAKE_IT' | 'FOUND_ELSEWHERE' | 'BY_MISTAKE' | 'OTHER';

/** Exact while the reservation is active or completed; only the city otherwise. */
export type ReservationPickup =
  | {
      exact: true;
      label: string | null;
      address_line: string;
      city: string | null;
      latitude: number;
      longitude: number;
    }
  | { exact: false; city: string | null };

/** One row of GET /api/reservations/mine */
export interface ReservationSummary {
  reservation_id: number;
  quantity: number;
  status: ReservationStatus;
  expires_at: string;
  created_at: string;
  updated_at: string;
  verified_at: string | null;
  verified_method: 'OTP' | 'QR' | null;
  food: {
    food_post_id: number;
    title: string;
    is_vegetarian: boolean;
    quantity_unit: string;
    status: string;
    cover_image_url: string | null;
  };
  provider: { user_id: number; display_name: string; avatar_url: string | null };
  pickup: ReservationPickup;
}

export interface ReservationList {
  items: ReservationSummary[];
  tab: ReservationTab;
  counts: Record<ReservationTab, number>;
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

/** GET /api/reservations/:id */
export interface ReservationDetails extends Omit<ReservationSummary, 'food' | 'provider'> {
  food: ReservationSummary['food'] & {
    prepared_at: string | null;
    available_until: string;
    category: { food_category_id: number; name: string } | null;
    allergens: Allergen[];
    quantities: { total: number; available: number; reserved: number; collected: number };
  };
  provider: ReservationSummary['provider'] & { rating: number | null; review_count: number };
  /** Only when the viewer is the provider */
  receiver?: { display_name: string };
  /** A code was issued before (it can't be shown again, only replaced) */
  has_pickup_code: boolean;
  viewer: {
    is_receiver: boolean;
    is_provider: boolean;
    can_cancel: boolean;
    can_show_code: boolean;
  };
}

/** POST /api/reservations/:id/pickup-code */
export interface PickupCode {
  otp: string;
  qr_token: string;
  /** data:image/png;base64,… */
  qr_image: string;
  valid_until: string;
}
