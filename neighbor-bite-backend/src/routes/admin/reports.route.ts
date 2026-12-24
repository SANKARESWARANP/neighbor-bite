import { Router } from "express";
import {
  actOnReportForAdmin,
  getReportForAdmin,
  listReportsForAdmin,
  updateReportForAdmin,
} from "../../controllers/admin/reports.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminReportRoutes = Router();

// Every route here is for admins only.
adminReportRoutes.use(AdminRequest);

adminReportRoutes.get("/", listReportsForAdmin);
adminReportRoutes.get("/:id", getReportForAdmin);
adminReportRoutes.patch("/:id", updateReportForAdmin);
adminReportRoutes.post("/:id/actions", actOnReportForAdmin);

export default adminReportRoutes;
