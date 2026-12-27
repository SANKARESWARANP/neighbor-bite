import { Router } from "express";
import {
  getNotifications,
  readAllNotifications,
  readNotification,
} from "../../../controllers/public/notifications/notifications.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";

const notificationRoutes = Router();

notificationRoutes.use(AuthRequest);

notificationRoutes.get("/", getNotifications);
notificationRoutes.patch("/read-all", readAllNotifications);
notificationRoutes.patch("/:id/read", readNotification);

export default notificationRoutes;
