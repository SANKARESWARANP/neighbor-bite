import { Router } from "express";
import { adminOverview } from "../../controllers/admin/overview.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminOverviewRoutes = Router();

adminOverviewRoutes.use(AdminRequest);
adminOverviewRoutes.get("/", adminOverview);

export default adminOverviewRoutes;
