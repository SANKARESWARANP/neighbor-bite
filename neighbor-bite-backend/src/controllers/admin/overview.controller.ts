import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { getAdminOverview } from "../../services/admin/overview/admin_overview.service";

export async function adminOverview(_req: AuthenticatedRequest, res: Response) {
  const overview = await getAdminOverview();
  return res.json(overview);
}
