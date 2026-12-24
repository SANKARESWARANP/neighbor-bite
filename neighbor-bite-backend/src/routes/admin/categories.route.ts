import { Router } from "express";
import {
  createCategoryForAdmin,
  deleteCategoryForAdmin,
  listCategoriesForAdmin,
  reorderCategoriesForAdmin,
  updateCategoryForAdmin,
} from "../../controllers/admin/categories.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminCategoryRoutes = Router();

// Every route here is for admins only.
adminCategoryRoutes.use(AdminRequest);

adminCategoryRoutes.get("/", listCategoriesForAdmin);
adminCategoryRoutes.post("/", createCategoryForAdmin);
// "/order" must come before "/:id".
adminCategoryRoutes.patch("/order", reorderCategoriesForAdmin);
adminCategoryRoutes.patch("/:id", updateCategoryForAdmin);
adminCategoryRoutes.delete("/:id", deleteCategoryForAdmin);

export default adminCategoryRoutes;
