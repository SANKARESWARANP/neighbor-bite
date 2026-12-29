import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import { readSettings, saveSettings } from "../../services/admin/settings/admin_settings.service";

// GET /api/admin/settings
export const getAdminSettings = async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await readSettings() });
};

// PATCH /api/admin/settings { "<group>.<name>": value, ... }
export const patchAdminSettings = async (req: AuthenticatedRequest, res: Response) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new AppError(400, "Send the settings to change as an object");
  }
  const data = await saveSettings(req.user!.id, body as Record<string, unknown>, req.ip ?? null);
  return res.status(200).json({ message: "Settings saved", data });
};
