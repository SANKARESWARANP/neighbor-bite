import { Router } from "express";
import {
  exportAdminUsers,
  getAdminUser,
  getAdminUserContact,
  listAdminUsers,
  reactivateAdminUser,
  suspendAdminUser,
  warnAdminUser,
} from "../../controllers/admin/users.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminUserRoutes = Router();

// Every route here is for admins only.
adminUserRoutes.use(AdminRequest);

adminUserRoutes.get("/", listAdminUsers);
// "/export" must come before "/:id".
adminUserRoutes.get("/export", exportAdminUsers);
adminUserRoutes.get("/:id", getAdminUser);
adminUserRoutes.get("/:id/contact", getAdminUserContact);
adminUserRoutes.post("/:id/suspend", suspendAdminUser);
adminUserRoutes.post("/:id/reactivate", reactivateAdminUser);
adminUserRoutes.post("/:id/warn", warnAdminUser);

export default adminUserRoutes;
