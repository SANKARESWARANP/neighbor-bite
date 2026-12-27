import { AppError } from "../../../middleware/error_handler";
import { Notification } from "../../../models";

export interface NotificationItem {
  notification_id: number;
  type: string;
  title: string;
  message: string;
  related_food_post_id: number | null;
  related_reservation_id: number | null;
  read_at: Date | null;
  created_at: Date;
}

export async function listNotifications(
  userId: number,
  limit = 25,
): Promise<{ items: NotificationItem[]; unread_count: number }> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 50);

  const [rows, unreadCount] = await Promise.all([
    Notification.findAll({
      where: { user_id: userId },
      order: [["created_at", "DESC"]],
      limit: safeLimit,
    }),
    Notification.count({
      where: { user_id: userId, read_at: null },
    }),
  ]);

  return {
    items: rows.map((n) => ({
      notification_id: n.notification_id,
      type: n.type,
      title: n.title,
      message: n.message,
      related_food_post_id: n.related_food_post_id,
      related_reservation_id: n.related_reservation_id,
      read_at: n.read_at,
      created_at: n.created_at,
    })),
    unread_count: unreadCount,
  };
}

export async function markNotificationRead(userId: number, notificationId: number) {
  const notification = await Notification.findOne({
    where: { notification_id: notificationId, user_id: userId },
  });

  if (!notification) {
    throw new AppError(404, "Notification not found");
  }

  if (!notification.read_at) {
    notification.read_at = new Date();
    await notification.save();
  }

  return { notification_id: notification.notification_id, read_at: notification.read_at };
}

export async function markAllNotificationsRead(userId: number) {
  const [updated] = await Notification.update(
    { read_at: new Date() },
    { where: { user_id: userId, read_at: null } },
  );

  return { updated };
}
