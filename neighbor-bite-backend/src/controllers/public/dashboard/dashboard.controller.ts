import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import { getDashboardSummary } from "../../../services/public/dashboard/dashboard.service";

function queryNumber(value: unknown, field: string, min: number, max: number) {
  if (value === undefined || value === "") return null;
  const number = Number(value);
  if (typeof value !== "string" || !Number.isFinite(number) || number < min || number > max) {
    throw new AppError(400, `${field} must be a number between ${min} and ${max}`);
  }
  return number;
}

export const getSummary = async (req: AuthenticatedRequest, res: Response) => {
  const latitude = queryNumber(req.query.lat, "lat", -90, 90);
  const longitude = queryNumber(req.query.lng, "lng", -180, 180);
  if ((latitude === null) !== (longitude === null)) {
    throw new AppError(400, "Send both lat and lng, or neither");
  }
  const tzOffset = Math.round(queryNumber(req.query.tz_offset, "tz_offset", -840, 840) ?? 0);
  const data = await getDashboardSummary(req.user!.id, { latitude, longitude }, tzOffset);
  return res.status(200).json({ data });
};
