import type { Request, Response } from "express";
import { publicConfig } from "../../../services/public/settings/settings.service";

// GET /api/config
export const getConfig = async (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ data: await publicConfig() });
};
