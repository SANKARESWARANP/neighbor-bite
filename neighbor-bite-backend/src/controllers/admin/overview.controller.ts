import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import { getAdminOverview } from "../../services/admin/overview/admin_overview.service";

// GET /api/admin/overview?tz_offset = the browser's getTimezoneOffset()
export async function adminOverview(req: AuthenticatedRequest, res: Response) {
  const { tz_offset = "0" } = req.query;
  const tzOffset = typeof tz_offset === "string" && tz_offset !== "" ? Number(tz_offset) : NaN;
  if (!Number.isInteger(tzOffset) || tzOffset < -840 || tzOffset > 840) {
    throw new AppError(400, "tz_offset must be a whole number from -840 to 840");
  }
  const overview = await getAdminOverview(tzOffset);
  return res.json(overview);
}
