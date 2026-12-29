import { Op, type WhereOptions } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { Notification } from "../../../models";
import { notificationLink, PROVIDER_TYPES, RECEIVER_TYPES } from "./notify.service";

/** The tabs of the Notifications page. */
export const NOTIFICATION_FILTERS = ["all", "unread", "reservations", "posts", "account"] as const;
export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number];

export interface NotificationItem {
  notification_id: number;
  type: string;
  /** The tab it belongs to */
  category: "reservations" | "posts" | "account";
  title: string;
  message: string;
  related_food_post_id: number | null;
  related_reservation_id: number | null;
  /** The page it opens in the app, if any */
  link: string | null;
  read_at: Date | null;
  created_at: Date;
}

function categoryOf(type: string): NotificationItem["category"] {
  if (RECEIVER_TYPES.includes(type)) return "reservations";
  if (PROVIDER_TYPES.includes(type)) return "posts";
  return "account";
}

function filterWhere(filter: NotificationFilter): WhereOptions {
  switch (filter) {
    case "all":
      return {};
    case "unread":
      return { read_at: null };
    case "reservations":
      return { type: RECEIVER_TYPES };
    case "posts":
      return { type: PROVIDER_TYPES };
    case "account":
      // Everything else, so a new type always has a tab.
      return { type: { [Op.notIn]: [...RECEIVER_TYPES, ...PROVIDER_TYPES] } };
  }
}

/** Newest first. `before` is the last notification_id already shown, to load the next ones. */
export async function listNotifications(
  userId: number,
  { limit = 25, filter = "all", before }: { limit?: number; filter?: NotificationFilter; before?: number } = {},
): Promise<{ items: NotificationItem[]; unread_count: number; has_more: boolean }> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 50);

  const [rows, unreadCount] = await Promise.all([
    Notification.findAll({
      where: {
        [Op.and]: [{ user_id: userId }, filterWhere(filter), before ? { notification_id: { [Op.lt]: before } } : {}],
      },
      order: [["notification_id", "DESC"]],
      limit: safeLimit + 1, // one extra, to know if there are more
    }),
    Notification.count({
      where: { user_id: userId, read_at: null },
    }),
  ]);

  return {
    items: rows.slice(0, safeLimit).map((n) => ({
      notification_id: n.notification_id,
      type: n.type,
      category: categoryOf(n.type),
      title: n.title,
      message: n.message,
      related_food_post_id: n.related_food_post_id,
      related_reservation_id: n.related_reservation_id,
      link: notificationLink(n),
      read_at: n.read_at,
      created_at: n.created_at,
    })),
    unread_count: unreadCount,
    has_more: rows.length > safeLimit,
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
  const newest = await Notification.max<number, Notification>("notification_id", { where: { user_id: userId } });
  const readUpTo = newest ?? 0;
  const [updated] = await Notification.update(
    { read_at: new Date() },
    { where: { user_id: userId, read_at: null, notification_id: { [Op.lte]: readUpTo } } },
  );

  return { updated, read_up_to: readUpTo };
}
