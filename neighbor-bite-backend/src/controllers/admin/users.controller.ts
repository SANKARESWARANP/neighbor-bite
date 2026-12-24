import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import {
  exportUsersCsv,
  getUserContact,
  getUserDetail,
  listUsers,
  USER_FILTERS,
  USER_SORTS,
  type UserFilter,
  type UserListQuery,
  type UserSort,
} from "../../services/admin/users/admin_users.service";
import {
  reactivateUser,
  SUSPENSION_DAYS,
  SUSPENSION_REASONS,
  suspendUser,
  warnUser,
} from "../../services/admin/users/suspension.service";
import type { SuspensionReason } from "../../models";

function text(value: unknown, field: string, max: number, required: boolean) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new AppError(400, `${field} is required`);
    return null;
  }
  if (typeof value !== "string") throw new AppError(400, `${field} must be text`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new AppError(400, `${field} is required`);
  if (trimmed.length > max) throw new AppError(400, `${field} must be at most ${max} characters`);
  return trimmed || null;
}

function userId(req: AuthenticatedRequest) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new AppError(400, "id must be a positive whole number");
  return id;
}

// ?q & filter=all|active|suspended|flagged & sort=newest|reports|no_shows & page & limit
function listQuery(req: AuthenticatedRequest): UserListQuery {
  const { q, filter = "all", sort = "newest", page = "1", limit = "20" } = req.query as Record<string, unknown>;
  if (!(USER_FILTERS as readonly unknown[]).includes(filter)) {
    throw new AppError(400, `filter must be one of: ${USER_FILTERS.join(", ")}`);
  }
  if (!(USER_SORTS as readonly unknown[]).includes(sort)) {
    throw new AppError(400, `sort must be one of: ${USER_SORTS.join(", ")}`);
  }
  const pageNumber = Number(page);
  const limitNumber = Number(limit);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 100000) throw new AppError(400, "page must be 1 or more");
  if (!Number.isInteger(limitNumber) || limitNumber < 1 || limitNumber > 100) throw new AppError(400, "limit must be 1 to 100");
  return {
    q: text(q, "q", 100, false),
    filter: filter as UserFilter,
    sort: sort as UserSort,
    page: pageNumber,
    limit: limitNumber,
  };
}

// GET /api/admin/users
export const listAdminUsers = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await listUsers(listQuery(req)) });
};

// GET /api/admin/users/export (CSV with full contact details; audit-logged)
export const exportAdminUsers = async (req: AuthenticatedRequest, res: Response) => {
  const csv = await exportUsersCsv(req.user!.id, { ...listQuery(req), page: 1 }, req.ip ?? null);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="neighborbite-users-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.setHeader("Cache-Control", "no-store");
  // The byte-order mark makes Excel read the file as UTF-8.
  return res.status(200).send("\uFEFF" + csv);
};

// GET /api/admin/users/:id
export const getAdminUser = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await getUserDetail(userId(req)) });
};

// GET /api/admin/users/:id/contact (audit-logged)
export const getAdminUserContact = async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ data: await getUserContact(req.user!.id, userId(req), req.ip ?? null) });
};

// POST /api/admin/users/:id/suspend { reason, days: 7 | 30 | null (permanent), note? }
export const suspendAdminUser = async (req: AuthenticatedRequest, res: Response) => {
  const body = req.body ?? {};
  if (!(SUSPENSION_REASONS as readonly unknown[]).includes(body.reason)) {
    throw new AppError(400, `reason is required, one of: ${SUSPENSION_REASONS.join(", ")}`);
  }
  if (body.days !== null && !(SUSPENSION_DAYS as readonly unknown[]).includes(body.days)) {
    throw new AppError(400, `days must be ${SUSPENSION_DAYS.join(" or ")}, or null for permanent`);
  }
  const data = await suspendUser(
    req.user!.id,
    userId(req),
    { reason: body.reason as SuspensionReason, days: body.days, note: text(body.note, "note", 1000, false) },
    req.ip ?? null,
  );
  return res.status(200).json({ message: "User suspended", data });
};

// POST /api/admin/users/:id/reactivate { note? }
export const reactivateAdminUser = async (req: AuthenticatedRequest, res: Response) => {
  const data = await reactivateUser(req.user!.id, userId(req), text(req.body?.note, "note", 1000, false), req.ip ?? null);
  return res.status(200).json({ message: "User reactivated", data });
};

// POST /api/admin/users/:id/warn { message, note? }
export const warnAdminUser = async (req: AuthenticatedRequest, res: Response) => {
  const message = text(req.body?.message, "message", 1000, true)!;
  if (message.length < 10) throw new AppError(400, "message must be at least 10 characters");
  const data = await warnUser(req.user!.id, userId(req), message, text(req.body?.note, "note", 1000, false), req.ip ?? null);
  return res.status(200).json({ message: "Warning sent", data });
};
