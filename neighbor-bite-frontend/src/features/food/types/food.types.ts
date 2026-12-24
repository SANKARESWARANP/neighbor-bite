/** GET /api/categories */
export interface FoodCategory {
  food_category_id: number;
  name: string;
  description: string | null;
  /** An icon name chosen by admins (see CATEGORY_ICONS); null = none */
  icon: string | null;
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

// ---- Map view: GET /api/foods/map ----

/** The visible map area, in degrees. */
export interface MapBounds {
  min_lng: number;
  min_lat: number;
  max_lng: number;
  max_lat: number;
}

export interface MapItem {
  food_post_id: number;
  title: string;
  is_vegetarian: boolean;
  status: FeedPostStatus;
  total_quantity: number;
  available_quantity: number;
  quantity_unit: string;
  available_until: string;
  category: { food_category_id: number; name: string } | null;
  cover_image_url: string | null;
  provider: { display_name: string };
  /** The approximate spot (about 1 km), never the pickup address */
  latitude: number;
  longitude: number;
  distance_km: number | null;
  is_mine: boolean;
}

export interface MapResult {
  items: MapItem[];
  /** All matches in the area; items stops at 300 */
  total: number;
  truncated: boolean;
  /** The viewer's own location (device or saved address), to centre the map */
  origin: { source: 'device' | 'address'; label: string | null; latitude: number; longitude: number } | null;
  filters: Omit<FeedResult['filters'], 'sort'>;
}

// ---- Food details: GET /api/foods/:id ----

export type PostStatus = FeedPostStatus | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
export type ReservationStatus =
  | 'ACTIVE'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'CANCELLED_BY_RECEIVER'
  | 'CANCELLED_BY_PROVIDER'
  | 'CANCELLED_BY_POST'
  | 'CANCELLED_BY_ADMIN';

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
  /** Set by the NeighborBite team: HIDDEN while they review it, REMOVED for good. */
  moderation?: PostModeration | null;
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

// ----- My food posts (GET /api/foods/mine) -----

export type FoodPostTab = 'active' | 'completed' | 'cancelled' | 'expired';

export type PostModeration = 'HIDDEN' | 'REMOVED';

export interface MyFoodPost {
  food_post_id: number;
  title: string;
  is_vegetarian: boolean;
  status: PostStatus;
  /** Set by the NeighborBite team: HIDDEN while they review it, REMOVED for good. */
  moderation?: PostModeration | null;
  category: { food_category_id: number; name: string } | null;
  quantity_unit: string;
  quantities: { total: number; available: number; reserved: number; collected: number };
  available_until: string;
  created_at: string;
  updated_at: string;
  cover_image_url: string | null;
  /** Reservations still waiting to be collected. */
  pending_pickups: number;
  /** Reservations that ended because the whole post was cancelled. */
  cancelled_reservations: number;
  /** Only for cancelled posts. */
  cancellation: PostCancellation | null;
  can_edit: boolean;
  can_cancel: boolean;
}

export interface MyFoodPostList {
  items: MyFoodPost[];
  tab: FoodPostTab;
  counts: Record<FoodPostTab, number>;
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

// ----- Food post details for its owner (GET /api/foods/:id/manage) -----

export type ProviderCancelReason = 'RECEIVER_LATE' | 'FOOD_UNAVAILABLE' | 'QUANTITY_TOO_LARGE' | 'OTHER';
export type PostCancelReason = 'FOOD_UNAVAILABLE' | 'QUALITY_CONCERN' | 'POSTED_BY_MISTAKE' | 'OTHER';

/** Why a post was cancelled, and the note the owner left for receivers. */
export interface PostCancellation {
  reason: string | null;
  message: string | null;
}

export interface PostReservation {
  reservation_id: number;
  quantity: number;
  status: ReservationStatus;
  expires_at: string;
  verified_at: string | null;
  verified_method: 'OTP' | 'QR' | null;
  created_at: string;
  updated_at: string;
  receiver: {
    user_id: number;
    display_name: string;
    avatar_url: string | null;
    rating: number | null;
    review_count: number;
    /** Food this person has collected so far, from anyone. */
    pickups: number;
  };
  /** Only for cancelled reservations: the reason given (receiver or provider codes) and the provider's note. */
  cancellation: { reason: string | null; message: string | null } | null;
  can_cancel: boolean;
}

export interface ManagedFoodPost {
  food_post_id: number;
  title: string;
  description: string | null;
  ingredients: string | null;
  is_vegetarian: boolean;
  status: PostStatus;
  /** Set by the NeighborBite team: HIDDEN while they review it, REMOVED for good. */
  moderation?: PostModeration | null;
  category: { food_category_id: number; name: string } | null;
  quantity_unit: string;
  quantities: { total: number; available: number; reserved: number; collected: number };
  prepared_at: string | null;
  available_until: string;
  created_at: string;
  updated_at: string;
  images: { food_image_id: number; image_url: string }[];
  allergens: Allergen[];
  pickup: { label: string | null; address_line: string; city: string | null } | null;
  pickup_address_id: number;
  edit_rules: EditRules;
  /** Newest first. */
  reservations: PostReservation[];
  /** Only for a cancelled post. */
  cancellation: PostCancellation | null;
  pending_pickups: number;
  can_edit: boolean;
  can_cancel: boolean;
}

// ----- Editing a post (PATCH /api/foods/:id) -----

/** Only the fields that changed are sent. null clears description, ingredients or prepared_at. */
export interface FoodPostChanges {
  title?: string;
  description?: string | null;
  ingredients?: string | null;
  category_id?: number;
  pickup_address_id?: number;
  is_vegetarian?: boolean;
  total_quantity?: number;
  quantity_unit?: string;
  prepared_at?: string | null;
  available_until?: string;
  allergen_ids?: number[];
}

/** What the edit form may change right now (part of GET /api/foods/:id/manage). */
export interface EditRules {
  /** Someone holds or has collected a reservation: food type, timing of preparation, ingredients, allergens, category and unit are fixed. */
  safety_locked: boolean;
  /** Reserved + collected (at least 1). */
  min_quantity: number;
  /** False while reservations are active: the deadline can only be extended. */
  deadline_can_move_earlier: boolean;
}
