import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import {
  exportDonationsCsv,
  getCollectionStats,
  getDonationStats,
  STATS_PERIODS,
  type StatsPeriod,
} from "../../../services/public/me/stats.service";

// ?period=6m|year|all (default 6m) & tz_offset = the browser's getTimezoneOffset()
function readQuery(req: AuthenticatedRequest) {
  const period = (req.query.period ?? "6m") as string;
  if (!(STATS_PERIODS as readonly string[]).includes(period)) {
    throw new AppError(400, `period must be one of: ${STATS_PERIODS.join(", ")}`);
  }
  const rawOffset = req.query.tz_offset;
  const tzOffset = rawOffset === undefined || rawOffset === "" ? 0 : Number(rawOffset);
  if (typeof rawOffset === "object" || !Number.isFinite(tzOffset) || tzOffset < -840 || tzOffset > 840) {
    throw new AppError(400, "tz_offset must be a number between -840 and 840");
  }
  return { period: period as StatsPeriod, tzOffset: Math.round(tzOffset) };
}

// GET /api/me/stats/donations
export const getMyDonationStats = async (req: AuthenticatedRequest, res: Response) => {
  const { period, tzOffset } = readQuery(req);
  return res.status(200).json({ data: await getDonationStats(req.user!.id, period, tzOffset) });
};

// GET /api/me/stats/donations/export (CSV download)
export const exportMyDonations = async (req: AuthenticatedRequest, res: Response) => {
  const { period, tzOffset } = readQuery(req);
  const csv = await exportDonationsCsv(req.user!.id, period, tzOffset);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="neighborbite-donations-${period}.csv"`);
  res.setHeader("Cache-Control", "no-store");
  // The byte-order mark makes Excel read the file as UTF-8.
  return res.status(200).send("\uFEFF" + csv);
};

// GET /api/me/stats/collections
export const getMyCollectionStats = async (req: AuthenticatedRequest, res: Response) => {
  const { period, tzOffset } = readQuery(req);
  return res.status(200).json({ data: await getCollectionStats(req.user!.id, period, tzOffset) });
};
