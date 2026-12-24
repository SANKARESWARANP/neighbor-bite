import { Router } from "express";
import {
  getFoodForAdmin,
  hideFoodForAdmin,
  listFoodsForAdmin,
  removeFoodForAdmin,
  unhideFoodForAdmin,
} from "../../controllers/admin/foods.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminFoodRoutes = Router();

// Every route here is for admins only.
adminFoodRoutes.use(AdminRequest);

adminFoodRoutes.get("/", listFoodsForAdmin);
adminFoodRoutes.get("/:id", getFoodForAdmin);
adminFoodRoutes.post("/:id/hide", hideFoodForAdmin);
adminFoodRoutes.post("/:id/unhide", unhideFoodForAdmin);
adminFoodRoutes.post("/:id/remove", removeFoodForAdmin);

export default adminFoodRoutes;
