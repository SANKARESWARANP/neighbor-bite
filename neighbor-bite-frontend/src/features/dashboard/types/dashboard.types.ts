import type { PostStatus } from '../../food/types/food.types';
import type { ReservationSummary } from '../../reservations/types/reservation.types';

/** GET /api/dashboard/summary */
export interface DashboardSummary {
  /** Food the viewer could reserve now (their own posts left out). */
  nearby: {
    posts: number;
    units: number;
    /** null when no location is known */
    radius_km: number | null;
    origin: { source: 'device' | 'address'; label: string | null } | null;
  };
  my_posts: {
    active: number;
    pending_pickups: number;
    /** The first few active posts, soonest deadline first. */
    items: {
      food_post_id: number;
      title: string;
      status: PostStatus;
      quantity_unit: string;
      quantities: { total: number; available: number; reserved: number; collected: number };
      available_until: string;
      pending_pickups: number;
    }[];
  };
  reservations: {
    active: number;
    /** The active reservation to collect soonest. */
    next: ReservationSummary | null;
  };
  /** Food collected from the viewer's posts. */
  donations: {
    pickups: number;
    units: number;
    pickups_this_month: number;
    /** Pickups since midnight 6 days ago, oldest first. */
    recent: { verified_at: string; quantity: number }[];
  };
  is_new: boolean;
}
