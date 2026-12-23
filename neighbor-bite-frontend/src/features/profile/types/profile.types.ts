/** GET /api/me */
export interface Profile {
  user_id: number;
  email: string;
  phone: string | null;
  display_name: string;
  full_name: string | null;
  about: string | null;
  avatar_url: string | null;
  role: 'USER' | 'ADMIN';
  email_verified_at: string | null;
  phone_verified_at: string | null;
  created_at: string;
}

/** PATCH /api/me. null clears a field; display_name can't be cleared. */
export interface ProfileUpdate {
  display_name?: string;
  full_name?: string | null;
  about?: string | null;
  phone?: string | null;
}

export interface Address {
  address_id: number;
  label: string | null;
  address_line: string;
  city: string | null;
  // MySQL DECIMAL columns come back as strings.
  latitude: string | number | null;
  longitude: string | number | null;
  is_default: boolean;
}

export interface AddressInput {
  label?: string | null;
  address_line?: string;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  is_default?: boolean;
}

export interface Preferences {
  /** null = no preference (All), true = veg only, false = non-veg */
  is_vegetarian: boolean | null;
  search_radius_km: number | null;
}
