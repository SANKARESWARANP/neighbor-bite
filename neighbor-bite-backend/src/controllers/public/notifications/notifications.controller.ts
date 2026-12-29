import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATION_FILTERS,
  type NotificationFilter,
} from "../../../services/public/notifications/notifications.service";

export async function getNotifications(req: AuthenticatedRequest, res: Response) {
  const limitRaw = req.query.limit ? Number(req.query.limit) : 25;
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 25;

  const filter = req.query.filter ?? "all";
  if (!NOTIFICATION_FILTERS.includes(filter as NotificationFilter)) {
    throw new AppError(400, `filter must be one of: ${NOTIFICATION_FILTERS.join(", ")}`);
  }
  const before = req.query.before === undefined ? undefined : Number(req.query.before);
  if (before !== undefined && (!Number.isInteger(before) || before < 1)) {
    throw new AppError(400, "before must be a notification id");
  }

  const result = await listNotifications(req.user!.id, { limit, filter: filter as NotificationFilter, before });
  return res.json(result);
}

export async function readNotification(req: AuthenticatedRequest, res: Response) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError(400, "Invalid notification id");
  }
  const result = await markNotificationRead(req.user!.id, id);
  return res.json(result);
}

export async function readAllNotifications(req: AuthenticatedRequest, res: Response) {
  const result = await markAllNotificationsRead(req.user!.id);
  return res.json(result);
}
