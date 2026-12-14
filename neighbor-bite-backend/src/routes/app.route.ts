import { Router } from "express";
import authRouter from "./public/auth/auth.route";
import foodRouter from "./food_management/food.route";

const routes = Router()

routes.use("/users", authRouter)
routes.use("/food", foodRouter)

export default routes