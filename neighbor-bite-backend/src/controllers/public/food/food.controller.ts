import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import { createFoodPost, getFoodDetails } from "../../../services/public/food/food.service";

// The request is multipart/form-data, so every field arrives as text.

function requiredText(value: unknown, field: string, max: number) {
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(400, `${field} is required`);
  }
  if (value.trim().length > max) {
    throw new AppError(400, `${field} must be at most ${max} characters`);
  }
  return value.trim();
}

function optionalText(value: unknown, field: string, max: number) {
  if (value === undefined || value === null || value === "") return null;
  return requiredText(value, field, max);
}

function wholeNumber(value: unknown, field: string, min: number, max: number) {
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) {
    throw new AppError(400, `${field} must be a whole number`);
  }
  const number = Number(value);
  if (number < min || number > max) {
    throw new AppError(400, `${field} must be between ${min} and ${max}`);
  }
  return number;
}

function trueOrFalse(value: unknown, field: string) {
  if (value !== "true" && value !== "false") {
    throw new AppError(400, `${field} must be true or false`);
  }
  return value === "true";
}

function dateTime(value: unknown, field: string) {
  const date = typeof value === "string" && value.trim() ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    throw new AppError(400, `${field} must be a date and time, e.g. 2026-12-19T18:30:00+05:30`);
  }
  return date;
}

// allergen_ids can be sent as repeated fields or as "1,3,5".
function idList(value: unknown, field: string) {
  if (value === undefined || value === "") return [];
  const parts = (Array.isArray(value) ? value : [value]).flatMap((part) =>
    typeof part === "string" ? part.split(",") : [part],
  );
  return parts.map((part) => wholeNumber(String(part).trim(), field, 1, 2147483647));
}

// POST /api/foods  (multipart/form-data: post fields + "images", 1 to 5 photos)
export const createFood = async (req: AuthenticatedRequest, res: Response) => {
  const body = req.body ?? {};
  const files = Array.isArray(req.files) ? req.files : [];

  if (files.length === 0) {
    throw new AppError(400, 'Add at least one photo in the "images" field');
  }

  const post = await createFoodPost(
    req.user!.id,
    {
      title: requiredText(body.title, "title", 200),
      description: optionalText(body.description, "description", 2000),
      ingredients: optionalText(body.ingredients, "ingredients", 1000),
      category_id: wholeNumber(body.category_id, "category_id", 1, 2147483647),
      pickup_address_id: wholeNumber(body.pickup_address_id, "pickup_address_id", 1, 2147483647),
      is_vegetarian: trueOrFalse(body.is_vegetarian, "is_vegetarian"),
      total_quantity: wholeNumber(body.total_quantity, "total_quantity", 1, 1000),
      quantity_unit: requiredText(body.quantity_unit, "quantity_unit", 50),
      prepared_at: body.prepared_at ? dateTime(body.prepared_at, "prepared_at") : null,
      available_until: dateTime(body.available_until, "available_until"),
      allergen_ids: idList(body.allergen_ids, "allergen_ids"),
    },
    files,
  );

  return res.status(201).json({ message: "Food post created", data: post });
};

export const getFood = async (req: AuthenticatedRequest, res: Response) => {
  const foodPostId = wholeNumber(req.params.id, "id", 1, 2147483647);
  const post = await getFoodDetails(foodPostId, req.user);
  return res.status(200).json({ data: post });
};
