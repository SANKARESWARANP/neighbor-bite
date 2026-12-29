import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import {
  ADMIN_CANCEL_REASONS,
  cancelReservationAsAdmin,
  exportReservationsCsv,
  getAdminReservation,
  listAdminReservations,
  RESERVATION_FILTERS,
  RESERVATION_PERIODS,
  type AdminCancelReason,
  type ReservationListQuery,
} from "../../services/admin/reservations/admin_reservations.service";

function reservationId(req: AuthenticatedRequest) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new AppError(400, "id must be a positive whole number");
  return id;
}

function optionalText(value: unknown, field: string, max: number) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new AppError(400, `${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new AppError(400, `${field} must be at most ${max} characters`);
  return trimmed || null;
}

function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]) {
  if (!(allowed as readonly unknown[]).includes(value)) throw new AppError(400, `${field} must be one of: ${allowed.join(", ")}`);
  return value as T;
}

function wholeNumber(value: unknown, field: string, min: number, max: number) {
  const number = typeof value === "string" && value !== "" ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new AppError(400, `${field} must be a whole number from ${min} to ${max}`);
  }
  return number;
}

function listQuery(req: AuthenticatedRequest): ReservationListQuery {
  const { q, filter = "all", period = "all", tz_offset = "0" } = req.query as Record<string, unknown>;
  return {
    q: optionalText(q, "q", 100),
    filter: oneOf(filter, "filter", RESERVATION_FILTERS),
    period: oneOf(period, "period", RESERVATION_PERIODS),
    tzOffset: wholeNumber(tz_offset, "tz_offset", -840, 840),
  };
}

// GET /api/admin/reservations?q & filter=all|ACTIVE|… & period=all|today|7d|30d & tz_offset & page & limit
export const listReservationsForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const { page = "1", limit = "20" } = req.query as Record<string, unknown>;
  const data = await listAdminReservations(
    listQuery(req),
    wholeNumber(page, "page", 1, 100000),
    wholeNumber(limit, "limit", 1, 100),
  );
  return res.status(200).json({ data });
};

// GET /api/admin/reservations/export: CSV of everything that matches
export const exportReservationsForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const csv = await exportReservationsCsv(req.user!.id, listQuery(req), req.ip ?? null);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="neighborbite-reservations-${new Date().toISOString().slice(0, 10)}.csv"`);
  // The byte order mark makes Excel read it as UTF-8.
  return res.status(200).send("\uFEFF" + csv);
};

// GET /api/admin/reservations/:id
export const getReservationForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await getAdminReservation(reservationId(req)) });
};

// POST /api/admin/reservations/:id/cancel { reason, note? } (a note is required when the reason is OTHER)
export const cancelReservationForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const reason = oneOf<AdminCancelReason>(req.body?.reason, "reason", ADMIN_CANCEL_REASONS);
  const note = optionalText(req.body?.note, "note", 200);
  if (reason === "OTHER" && !note) throw new AppError(400, "note is required when the reason is OTHER");
  const data = await cancelReservationAsAdmin(req.user!.id, reservationId(req), { reason, note }, req.ip ?? null);
  return res.status(200).json({ message: "Reservation cancelled", data });
};
