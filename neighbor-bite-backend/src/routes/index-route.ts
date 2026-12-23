import { Application } from "express";
import authRoutes from "./public/auth/auth.route";
import meRoutes from "./public/me/me.route";
import foodRoutes from "./public/food/food.route";
import reservationRoutes from "./public/reservations/reservation.route";
import collectionRoutes from "./public/collections/collection.route";
import { allergenRoutes, categoryRoutes } from "./public/catalog/catalog.route";

export const SetUpRoutes = (app: Application): void => {
    app.use("/api/auth", authRoutes)
    app.use("/api/me", meRoutes)
    app.use("/api/foods", foodRoutes)
    app.use("/api/reservations", reservationRoutes)
    app.use("/api/collections", collectionRoutes)
    app.use("/api/categories", categoryRoutes)
    app.use("/api/allergens", allergenRoutes)
}