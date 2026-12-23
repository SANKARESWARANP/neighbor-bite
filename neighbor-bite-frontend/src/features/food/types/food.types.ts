/** GET /api/categories */
export interface FoodCategory {
  food_category_id: number;
  name: string;
  description: string | null;
  /** Food must be collected within this many hours of preparation; null = no limit. */
  max_shelf_life_hours: number | null;
}

/** GET /api/allergens */
export interface Allergen {
  allergen_id: number;
  name: string;
}

/** POST /api/foods (sent as multipart/form-data with 1 to 5 "images"). */
export interface NewFoodPost {
  title: string;
  description: string | null;
  ingredients: string | null;
  category_id: number;
  pickup_address_id: number;
  is_vegetarian: boolean;
  total_quantity: number;
  quantity_unit: string;
  /** ISO date-time */
  prepared_at: string | null;
  /** ISO date-time */
  available_until: string;
  allergen_ids: number[];
}

/** The created post, as returned by POST /api/foods. */
export interface CreatedFoodPost {
  food_post_id: number;
  title: string;
  status: string;
  available_until: string;
}

// ---- Find food: GET /api/foods ----

export type FeedSort = 'nearest' | 'recent' | 'deadline' | 'quantity';
export type VegFilter = 'all' | 'veg' | 'nonveg';
export type FeedPostStatus = 'AVAILABLE' | 'PARTIALLY_RESERVED' | 'FULLY_RESERVED';

/** What the page asks for. Left-out values fall back to the user's saved preferences. */
export interface FeedParams {
  q?: string;
  category_ids?: number[];
  veg?: VegFilter;
  radius_km?: number;
  /** false also shows fully reserved posts */
  available_now?: boolean;
  exclude_allergen_ids?: number[];
  sort?: FeedSort;
  page?: number;
  limit?: number;
  /** The device's position; without it the user's default address is used. */
  latitude?: number;
  longitude?: number;
}

export interface FeedItem {
  food_post_id: number;
  title: string;
  is_vegetarian: boolean;
  status: FeedPostStatus;
  total_quantity: number;
  available_quantity: number;
  reserved_quantity: number;
  collected_quantity: number;
  quantity_unit: string;
  prepared_at: string | null;
  available_until: string;
  created_at: string;
  /** Approximate (about 1 km); null when there is no location to measure from */
  distance_km: number | null;
  category: { food_category_id: number; name: string } | null;
  cover_image_url: string | null;
  provider: {
    user_id: number;
    display_name: string;
    avatar_url: string | null;
    rating: number | null;
    review_count: number;
  };
  is_mine: boolean;
}

export interface FeedResult {
  items: FeedItem[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  /** Where distances are measured from; null = no location known */
  origin: { source: 'device' | 'address'; label: string | null } | null;
  /** The filters the server actually applied (after saved preferences) */
  filters: {
    q: string | null;
    category_ids: number[];
    veg: VegFilter;
    /** null when there is no location */
    radius_km: number | null;
    available_now: boolean;
    exclude_allergen_ids: number[];
    sort: FeedSort;
  };
}

// ---- Food details: GET /api/foods/:id ----

export type PostStatus = FeedPostStatus | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
export type ReservationStatus =
  | 'ACTIVE'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'CANCELLED_BY_RECEIVER'
  | 'CANCELLED_BY_PROVIDER'
  | 'CANCELLED_BY_POST';

export interface MyReservation {
  reservation_id: number;
  quantity: number;
  status: ReservationStatus;
  expires_at: string;
  created_at: string;
}

/** Exact only for the owner, admins and people with a reservation; otherwise rounded to about 1 km. */
export type Pickup =
  | {
      exact: true;
      label: string | null;
      address_line: string;
      city: string | null;
      latitude: number;
      longitude: number;
    }
  | { exact: false; city: string | null; latitude: number; longitude: number };

export interface FoodDetails {
  food_post_id: number;
  title: string;
  description: string | null;
  ingredients: string | null;
  is_vegetarian: boolean;
  status: PostStatus;
  total_quantity: number;
  available_quantity: number;
  reserved_quantity: number;
  collected_quantity: number;
  quantity_unit: string;
  prepared_at: string | null;
  available_until: string;
  created_at: string;
  category: { food_category_id: number; name: string } | null;
  images: { food_image_id: number; image_url: string; sort_order: number }[];
  allergens: Allergen[];
  distance_km: number | null;
  pickup: Pickup;
  provider: FeedItem['provider'];
  viewer: {
    is_owner: boolean;
    can_reserve: boolean;
    my_reservation: MyReservation | null;
  };
}

/** POST /api/foods/:id/reservations */
export interface ReserveResult {
  reservation: MyReservation & { food_post_id: number };
  available_quantity: number;
  post_status: PostStatus;
}
