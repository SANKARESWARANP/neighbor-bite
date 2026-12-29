import api from '../../../shared/utils/api/client';

export type NotificationCategory = 'reservations' | 'posts' | 'account';
export type NotificationFilter = 'all' | 'unread' | NotificationCategory;

export interface NotificationItem {
  notification_id: number;
  type: string;
  category: NotificationCategory;
  title: string;
  message: string;
  related_food_post_id: number | null;
  related_reservation_id: number | null;
  /** The page it opens, if any */
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  unread_count: number;
  has_more: boolean;
}

interface ListOptions {
  limit?: number;
  filter?: NotificationFilter;
  /** The last notification already shown; loads the ones older than it. */
  before?: number;
}

export async function listNotifications(params: ListOptions, signal?: AbortSignal): Promise<NotificationListResponse> {
  const { data } = await api.get<NotificationListResponse>('/api/notifications', { params, signal });
  return data;
}

export async function markNotificationRead(id: number): Promise<void> {
  await api.patch(`/api/notifications/${id}/read`);
}

/** Returns the newest notification that was marked read. */
export async function markAllNotificationsRead(): Promise<number> {
  const { data } = await api.patch<{ read_up_to: number }>('/api/notifications/read-all');
  return data.read_up_to;
}
