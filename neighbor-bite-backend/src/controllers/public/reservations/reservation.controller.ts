import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import {
  cancelReservation,
  reserveFood,
} from "../../../services/public/reservations/reservation.service";
import {
  getReservation,
  issuePickupCode,
  listMyReservations,
  RESERVATION_TABS,
  type ReservationTab,
} from "../../../services/public/reservations/my_reservations.service";

function positiveId(value: unknown, field: string) {
  const text = String(value ?? "");
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 2147483647) {
    throw new AppError(400, `${field} must be a positive whole number`);
  }
  return Number(text);
}

// The key can come as the Idempotency-Key header or as idempotency_key in the body.
function idempotencyKey(req: AuthenticatedRequest) {
  const raw = req.get("Idempotency-Key") ?? req.body?.idempotency_key;
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(raw)) {
    throw new AppError(400, "Idempotency key must be 8 to 100 letters, digits, - or _");
  }
  return raw;
}

// POST /api/foods/:id/reservations  { quantity, idempotency_key? }
export const createReservation = async (req: AuthenticatedRequest, res: Response) => {
  const foodPostId = positiveId(req.params.id, "id");
  const quantity = req.body?.quantity;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
    throw new AppError(400, "quantity must be a whole number from 1 to 1000");
  }

  const result = await reserveFood(req.user!.id, foodPostId, quantity, idempotencyKey(req));
  return res.status(result.status).json(result.body);
};

// POST /api/reservations/:id/cancel
//   The person who reserved: { reason?: CANT_MAKE_IT | FOUND_ELSEWHERE | BY_MISTAKE | OTHER }
//   The post's provider:     { reason: RECEIVER_LATE | FOOD_UNAVAILABLE | QUANTITY_TOO_LARGE | OTHER, message? }
// Which reasons are allowed depends on who is asking, so the service checks them.
export const cancelMyReservation = async (req: AuthenticatedRequest, res: Response) => {
  const reservationId = positiveId(req.params.id, "id");
  const reason = req.body?.reason ?? null;
  if (reason !== null && typeof reason !== "string") {
    throw new AppError(400, "reason must be text");
  }
  const rawMessage = req.body?.message ?? null;
  if (rawMessage !== null && typeof rawMessage !== "string") {
    throw new AppError(400, "message must be text");
  }
  const message = rawMessage?.trim() || null;
  if (message && message.length > 500) {
    throw new AppError(400, "message must be at most 500 characters");
  }
  const data = await cancelReservation(req.user!.id, reservationId, { reason, message });
  return res.status(200).json({ message: "Reservation cancelled", data });
};

function pageNumber(value: unknown, fallback: number, max: number) {
  if (value === undefined || value === "") return fallback;
  const text = String(value);
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > max) {
    throw new AppError(400, `page and limit must be whole numbers from 1 to ${max}`);
  }
  return Number(text);
}

// GET /api/reservations/mine?tab=active|completed|cancelled|expired&page&limit
export const listMine = async (req: AuthenticatedRequest, res: Response) => {
  const tab = (req.query.tab ?? "active") as string;
  if (!(tab in RESERVATION_TABS)) {
    throw new AppError(400, `tab must be one of: ${Object.keys(RESERVATION_TABS).join(", ")}`);
  }
  const data = await listMyReservations(
    req.user!.id,
    tab as ReservationTab,
    pageNumber(req.query.page, 1, 10000),
    pageNumber(req.query.limit, 10, 50),
  );
  return res.status(200).json({ data });
};

// GET /api/reservations/:id
export const getOne = async (req: AuthenticatedRequest, res: Response) => {
  const data = await getReservation(req.user!.id, positiveId(req.params.id, "id"));
  return res.status(200).json({ data });
};

// POST /api/reservations/:id/pickup-code (makes a new code; the old one stops working)
export const newPickupCode = async (req: AuthenticatedRequest, res: Response) => {
  const data = await issuePickupCode(req.user!.id, positiveId(req.params.id, "id"));
  // The code is a secret: never cache it.
  res.set("Cache-Control", "no-store");
  return res.status(200).json({ data });
};
