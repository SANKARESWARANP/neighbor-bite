import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth_middleware";
import { AppError } from "../../middleware/error_handler";
import {
  CATEGORY_ICONS,
  createCategory,
  deleteCategory,
  listAdminCategories,
  reorderCategories,
  updateCategory,
  type CategoryIcon,
  type CategoryInput,
} from "../../services/admin/categories/admin_categories.service";

const MAX_SHELF_HOURS = 24 * 30;

function categoryId(req: AuthenticatedRequest) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new AppError(400, "id must be a positive whole number");
  return id;
}

/**
 * Reads the category fields from the body. For a new category every required
 * field must be there; for an edit, only the fields sent are checked.
 */
function readInput(body: Record<string, unknown>, partial: boolean): Partial<CategoryInput> {
  const input: Partial<CategoryInput> = {};

  if (body.name !== undefined || !partial) {
    if (typeof body.name !== "string" || !body.name.trim()) throw new AppError(400, "name is required");
    const name = body.name.trim().replace(/\s+/g, " ");
    if (name.length > 100) throw new AppError(400, "name must be at most 100 characters");
    input.name = name;
  }
  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") throw new AppError(400, "description must be text");
    const description = (body.description as string | null)?.trim() || null;
    if (description && description.length > 500) throw new AppError(400, "description must be at most 500 characters");
    input.description = description;
  } else if (!partial) {
    input.description = null;
  }
  if (body.icon !== undefined) {
    if (body.icon !== null && !(CATEGORY_ICONS as readonly unknown[]).includes(body.icon)) {
      throw new AppError(400, `icon must be one of: ${CATEGORY_ICONS.join(", ")}`);
    }
    input.icon = body.icon as CategoryIcon | null;
  } else if (!partial) {
    input.icon = null;
  }
  if (body.max_shelf_life_hours !== undefined) {
    const hours = body.max_shelf_life_hours;
    if (hours !== null && (typeof hours !== "number" || !Number.isInteger(hours) || hours < 1 || hours > MAX_SHELF_HOURS)) {
      throw new AppError(400, `max_shelf_life_hours must be a whole number from 1 to ${MAX_SHELF_HOURS}, or null for no limit`);
    }
    input.max_shelf_life_hours = hours as number | null;
  } else if (!partial) {
    input.max_shelf_life_hours = null;
  }
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") throw new AppError(400, "is_active must be true or false");
    input.is_active = body.is_active;
  } else if (!partial) {
    input.is_active = true;
  }
  return input;
}

// GET /api/admin/categories
export const listCategoriesForAdmin = async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await listAdminCategories() });
};

// POST /api/admin/categories { name, description?, icon?, max_shelf_life_hours?, is_active? }
export const createCategoryForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const input = readInput(req.body ?? {}, false) as CategoryInput;
  return res.status(201).json({ message: "Category added", data: await createCategory(req.user!.id, input, req.ip ?? null) });
};

// PATCH /api/admin/categories/:id (any of the fields above)
export const updateCategoryForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const input = readInput(req.body ?? {}, true);
  if (Object.keys(input).length === 0) throw new AppError(400, "Send at least one field to change");
  return res.status(200).json({ message: "Category saved", data: await updateCategory(req.user!.id, categoryId(req), input, req.ip ?? null) });
};

// DELETE /api/admin/categories/:id (only if no post uses it)
export const deleteCategoryForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ message: "Category deleted", data: await deleteCategory(req.user!.id, categoryId(req), req.ip ?? null) });
};

// PATCH /api/admin/categories/order { ids: [every category id, in the new order] }
export const reorderCategoriesForAdmin = async (req: AuthenticatedRequest, res: Response) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => !Number.isInteger(id) || id < 1)) {
    throw new AppError(400, "ids must be a list of category ids");
  }
  return res.status(200).json({ message: "Order saved", data: await reorderCategories(req.user!.id, ids, req.ip ?? null) });
};
