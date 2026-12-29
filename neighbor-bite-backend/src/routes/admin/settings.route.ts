import { Router } from "express";
import { getAdminSettings, patchAdminSettings } from "../../controllers/admin/settings.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminSettingsRoutes = Router();

adminSettingsRoutes.use(AdminRequest);

adminSettingsRoutes.get("/", getAdminSettings);
adminSettingsRoutes.patch("/", patchAdminSettings);

export default adminSettingsRoutes;
