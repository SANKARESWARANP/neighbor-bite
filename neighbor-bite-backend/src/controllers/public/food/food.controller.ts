import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import { createFoodPost, getFoodDetails } from "../../../services/public/food/food.service";
import {
  listFoodPosts,
  MAX_RADIUS_KM,
  type FeedSort,
  type VegFilter,
} from "../../../services/public/food/food_feed.service";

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
  // Optional ?lat&lng: the device's position, for the distance.
  const latitude = queryNumber(req.query.lat, "lat", -90, 90);
  const longitude = queryNumber(req.query.lng, "lng", -180, 180);
  const device = latitude !== null && longitude !== null ? { latitude, longitude } : { latitude: null, longitude: null };
  const post = await getFoodDetails(foodPostId, req.user, device);
  return res.status(200).json({ data: post });
};

const SORTS: FeedSort[] = ["nearest", "recent", "deadline", "quantity"];
const VEG_FILTERS: VegFilter[] = ["all", "veg", "nonveg"];

function queryText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function queryNumber(value: unknown, field: string, min: number, max: number) {
  const text = queryText(value);
  if (text === null) return null;
  const number = Number(text);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new AppError(400, `${field} must be a number between ${min} and ${max}`);
  }
  return number;
}

function oneOf<T extends string>(value: unknown, field: string, allowed: T[]) {
  const text = queryText(value);
  if (text === null) return null;
  if (!allowed.includes(text as T)) {
    throw new AppError(400, `${field} must be one of: ${allowed.join(", ")}`);
  }
  return text as T;
}

export const listFoods = async (req: AuthenticatedRequest, res: Response) => {
  const query = req.query;
  const latitude = queryNumber(query.lat, "lat", -90, 90);
  const longitude = queryNumber(query.lng, "lng", -180, 180);
  if ((latitude === null) !== (longitude === null)) {
    throw new AppError(400, "Send both lat and lng, or neither");
  }

  const result = await listFoodPosts(
    {
      q: queryText(query.q)?.slice(0, 100) ?? null,
      category_ids: idList(queryText(query.category) ?? undefined, "category"),
      veg: oneOf(query.veg, "veg", VEG_FILTERS),
      radius_km: queryNumber(query.radius, "radius", 1, MAX_RADIUS_KM),
      available_now: query.available !== "false",
      exclude_allergen_ids: idList(queryText(query.exclude_allergens) ?? undefined, "exclude_allergens"),
      sort: oneOf(query.sort, "sort", SORTS) ?? "nearest",
      page: Math.floor(queryNumber(query.page, "page", 1, 10000) ?? 1),
      limit: Math.floor(queryNumber(query.limit, "limit", 1, 48) ?? 9),
      latitude,
      longitude,
    },
    req.user?.id,
  );

  return res.status(200).json({ data: result });
};
