import { Application } from "express";
import authRoutes from "./public/auth/auth.route";
import meRoutes from "./public/me/me.route";
import foodRoutes from "./public/food/food.route";
import { allergenRoutes, categoryRoutes } from "./public/catalog/catalog.route";

export const SetUpRoutes = (app: Application): void => {
    app.use("/api/auth", authRoutes)
    app.use("/api/me", meRoutes)
    app.use("/api/foods", foodRoutes)
    app.use("/api/categories", categoryRoutes)
    app.use("/api/allergens", allergenRoutes)
}