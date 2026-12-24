import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import {
  getAdminFood,
  hideFood,
  listAdminFoods,
  POST_FILTERS,
  REMOVE_REASONS,
  removeFood,
  unhideFood,
  type PostFilter,
  type RemoveReason,
} from "../../services/admin/foods/admin_foods.service";

function postId(req: AuthenticatedRequest) {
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

// GET /api/admin/foods?q & filter=all|AVAILABLE|…|EXPIRED|flagged|hidden|removed & page & limit
export const listFoodsForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const { q, filter = "all", page = "1", limit = "20" } = req.query as Record<string, unknown>;
  if (!(POST_FILTERS as readonly unknown[]).includes(filter)) {
    throw new AppError(400, `filter must be one of: ${POST_FILTERS.join(", ")}`);
  }
  const pageNumber = Number(page);
  const limitNumber = Number(limit);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 100000) throw new AppError(400, "page must be 1 or more");
  if (!Number.isInteger(limitNumber) || limitNumber < 1 || limitNumber > 100) throw new AppError(400, "limit must be 1 to 100");
  const data = await listAdminFoods({
    q: optionalText(q, "q", 100),
    filter: filter as PostFilter,
    page: pageNumber,
    limit: limitNumber,
  });
  return res.status(200).json({ data });
};

// GET /api/admin/foods/:id
export const getFoodForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await getAdminFood(postId(req)) });
};

// POST /api/admin/foods/:id/hide { reason } (internal; the provider gets a general message)
export const hideFoodForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const reason = optionalText(req.body?.reason, "reason", 255);
  if (!reason) throw new AppError(400, "reason is required");
  return res.status(200).json({ message: "Post hidden", data: await hideFood(req.user!.id, postId(req), reason, req.ip ?? null) });
};

// POST /api/admin/foods/:id/unhide
export const unhideFoodForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ message: "Post visible again", data: await unhideFood(req.user!.id, postId(req), req.ip ?? null) });
};

// POST /api/admin/foods/:id/remove { reason, alert_collected, suspend_provider, note? }
export const removeFoodForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const body = req.body ?? {};
  if (!(REMOVE_REASONS as readonly unknown[]).includes(body.reason)) {
    throw new AppError(400, `reason is required, one of: ${REMOVE_REASONS.join(", ")}`);
  }
  for (const field of ["alert_collected", "suspend_provider"]) {
    if (typeof body[field] !== "boolean") throw new AppError(400, `${field} must be true or false`);
  }
  const data = await removeFood(
    req.user!.id,
    postId(req),
    {
      reason: body.reason as RemoveReason,
      alert_collected: body.alert_collected,
      suspend_provider: body.suspend_provider,
      note: optionalText(body.note, "note", 200),
    },
    req.ip ?? null,
  );
  return res.status(200).json({ message: "Post removed", data });
};
