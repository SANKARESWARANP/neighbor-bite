/** GET /api/admin/categories */
export interface AdminCategory {
  food_category_id: number;
  name: string;
  /** Shown under the category on Post food (safety guidance) */
  description: string | null;
  icon: string | null;
  /** null = no limit */
  max_shelf_life_hours: number | null;
  is_active: boolean;
  sort_order: number;
  updated_at: string;
  /** Available, partly or fully reserved posts in this category */
  active_posts: number;
  /** Every post ever made in it (a category with posts can't be deleted) */
  total_posts: number;
}

export interface CategoryInput {
  name: string;
  description: string | null;
  icon: string | null;
  max_shelf_life_hours: number | null;
  is_active: boolean;
}
