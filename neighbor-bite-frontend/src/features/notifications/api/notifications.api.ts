import api from '../../../shared/utils/api/client';

export interface NotificationItem {
  notification_id: number;
  type: string;
  title: string;
  message: string;
  related_food_post_id: number | null;
  related_reservation_id: number | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  unread_count: number;
}

export async function listNotifications(limit = 25, signal?: AbortSignal): Promise<NotificationListResponse> {
  const { data } = await api.get<NotificationListResponse>(`/api/notifications?limit=${limit}`, { signal });
  return data;
}

export async function markNotificationRead(id: number): Promise<void> {
  await api.patch(`/api/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.patch('/api/notifications/read-all');
}
