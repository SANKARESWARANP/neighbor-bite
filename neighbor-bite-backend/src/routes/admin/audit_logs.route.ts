import { Router } from "express";
import { exportAuditLogs, getAuditLogs } from "../../controllers/admin/audit_logs.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminAuditRoutes = Router();

adminAuditRoutes.use(AdminRequest);

adminAuditRoutes.get("/", getAuditLogs);
adminAuditRoutes.get("/export", exportAuditLogs);

export default adminAuditRoutes;
