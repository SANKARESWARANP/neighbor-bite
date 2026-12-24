export type UserFilter = 'all' | 'active' | 'suspended' | 'flagged';
export type UserSort = 'newest' | 'reports' | 'no_shows';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
export type SuspensionReason = 'NO_SHOWS' | 'UNSAFE_FOOD' | 'FRAUD_SPAM' | 'HARASSMENT' | 'OTHER';

export interface UserFlag {
  code: 'BULK_RESERVING' | 'NO_SHOWS' | 'REPORTED';
  text: string;
}

interface UserCounts {
  posts: number;
  pickups: number;
  no_shows: number;
  /** Reports from other users about their posts or reservations */
  reports: number;
}

/** GET /api/admin/users: email and phone are masked */
export interface AdminUserRow extends UserCounts {
  user_id: number;
  display_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: 'USER' | 'ADMIN';
  status: AccountStatus;
  created_at: string;
  flags: UserFlag[];
  suspended_until: string | null;
}

export interface AdminUserList {
  items: AdminUserRow[];
  counts: Record<UserFilter, number>;
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface HistoryEntry {
  action: 'USER_SUSPENDED' | 'USER_REACTIVATED' | 'USER_SUSPENSION_ENDED' | 'USER_WARNED' | 'ADMIN_VIEWED_CONTACT';
  at: string;
  by: string | null;
  details: Record<string, unknown> | null;
}

/** GET /api/admin/users/:id */
export interface AdminUserDetail {
  user_id: number;
  display_name: string;
  full_name: string | null;
  avatar_url: string | null;
  role: 'USER' | 'ADMIN';
  status: AccountStatus;
  email: string;
  phone: string | null;
  email_verified: boolean;
  phone_verified: boolean;
  created_at: string;
  last_login_at: string | null;
  stats: UserCounts & {
    open_posts: number;
    active_reservations: number;
    reliability: number | null;
    rating: number | null;
    review_count: number;
  };
  flags: UserFlag[];
  suspension: {
    reason: SuspensionReason | null;
    until: string | null;
    note: string | null;
    since: string | null;
    by: string | null;
  } | null;
  history: HistoryEntry[];
  can_moderate: boolean;
}

export interface UserListParams {
  q: string;
  filter: UserFilter;
  sort: UserSort;
  page: number;
}
