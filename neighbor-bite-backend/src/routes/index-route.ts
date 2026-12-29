import { Application } from "express";
import authRoutes from "./public/auth/auth.route";
import meRoutes from "./public/me/me.route";
import foodRoutes from "./public/food/food.route";
import reservationRoutes from "./public/reservations/reservation.route";
import collectionRoutes from "./public/collections/collection.route";
import { allergenRoutes, categoryRoutes } from "./public/catalog/catalog.route";
import dashboardRoutes from "./public/dashboard/dashboard.route";
import reviewRoutes from "./public/reviews/reviews.route";
import reportRoutes from "./public/reports/reports.route";
import notificationRoutes from "./public/notifications/notifications.route";
import aiRoutes from "./public/ai/ai.route";
import configRoutes from "./public/config/config.route";
import adminUserRoutes from "./admin/users.route";
import adminCategoryRoutes from "./admin/categories.route";
import adminFoodRoutes from "./admin/foods.route";
import adminReservationRoutes from "./admin/reservations.route";
import adminReportRoutes from "./admin/reports.route";
import adminOverviewRoutes from "./admin/overview.route";
import adminSettingsRoutes from "./admin/settings.route";
import adminAuditRoutes from "./admin/audit_logs.route";

export const SetUpRoutes = (app: Application): void => {
    app.use("/api/auth", authRoutes)
    app.use("/api/me", meRoutes)
    app.use("/api/foods", foodRoutes)
    app.use("/api/dashboard", dashboardRoutes)
    app.use("/api/reservations", reservationRoutes)
    app.use("/api/collections", collectionRoutes)
    app.use("/api/categories", categoryRoutes)
    app.use("/api/allergens", allergenRoutes)
    app.use("/api/reviews", reviewRoutes)
    app.use("/api/reports", reportRoutes)
    app.use("/api/notifications", notificationRoutes)
    app.use("/api/ai", aiRoutes)
    app.use("/api/config", configRoutes)
    app.use("/api/admin/users", adminUserRoutes)
    app.use("/api/admin/categories", adminCategoryRoutes)
    app.use("/api/admin/foods", adminFoodRoutes)
    app.use("/api/admin/reservations", adminReservationRoutes)
    app.use("/api/admin/reports", adminReportRoutes)
    app.use("/api/admin/overview", adminOverviewRoutes)
    app.use("/api/admin/settings", adminSettingsRoutes)
    app.use("/api/admin/audit-logs", adminAuditRoutes)
}