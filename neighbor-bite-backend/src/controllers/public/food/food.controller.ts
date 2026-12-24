import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import { createFoodPost, getFoodDetails } from "../../../services/public/food/food.service";
import {
  listFoodPosts,
  listMapPosts,
  MAX_RADIUS_KM,
  type Bbox,
  type FeedSort,
  type VegFilter,
} from "../../../services/public/food/food_feed.service";
import {
  FOOD_POST_TABS,
  getMyFoodPost,
  listMyFoodPosts,
  type FoodPostTab,
} from "../../../services/public/food/my_food_posts.service";
import {
  cancelFoodPost,
  POST_CANCEL_REASONS,
  type PostCancelReason,
} from "../../../services/public/reservations/reservation.service";
import {
  updateFoodPost,
  type PhotoSlot,
  type UpdateFoodPostInput,
} from "../../../services/public/food/food_edit.service";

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
  // Optional ?lat&lng: the device's position, for the distance.
  const latitude = queryNumber(req.query.lat, "lat", -90, 90);
  const longitude = queryNumber(req.query.lng, "lng", -180, 180);
  const device = latitude !== null && longitude !== null ? { latitude, longitude } : { latitude: null, longitude: null };
  const post = await getFoodDetails(foodPostId, req.user, device);
  return res.status(200).json({ data: post });
};

// ---- GET /api/foods (query string) ----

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

// GET /api/foods?q&category=1,2&veg=all|veg|nonveg&radius=5&available=true|false
//   &exclude_allergens=1,3&sort=nearest|recent|deadline|quantity&page=1&limit=9&lat&lng
// Left-out veg and radius fall back to the user's saved preferences.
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

/** "minLng,minLat,maxLng,maxLat" -> a box, or null when not sent. */
function parseBbox(value: unknown): Bbox | null {
  const text = queryText(value);
  if (text === null) return null;
  const parts = text.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    throw new AppError(400, "bbox must be minLng,minLat,maxLng,maxLat");
  }
  const [minLng, minLat, maxLng, maxLat] = parts;
  if (minLng < -180 || maxLng > 180 || minLat < -90 || maxLat > 90 || minLng > maxLng || minLat > maxLat) {
    throw new AppError(400, "bbox is outside the map, or min is greater than max");
  }
  return { min_lng: minLng, min_lat: minLat, max_lng: maxLng, max_lat: maxLat };
}

// GET /api/foods/map?bbox=minLng,minLat,maxLng,maxLat&lat&lng&q&category&veg&radius&available&exclude_allergens
// Same filters as the feed. Without bbox, the posts within the radius (first load).
export const listFoodMap = async (req: AuthenticatedRequest, res: Response) => {
  const query = req.query;
  const latitude = queryNumber(query.lat, "lat", -90, 90);
  const longitude = queryNumber(query.lng, "lng", -180, 180);
  if ((latitude === null) !== (longitude === null)) {
    throw new AppError(400, "Send both lat and lng, or neither");
  }

  const result = await listMapPosts(
    {
      q: queryText(query.q)?.slice(0, 100) ?? null,
      category_ids: idList(queryText(query.category) ?? undefined, "category"),
      veg: oneOf(query.veg, "veg", VEG_FILTERS),
      radius_km: queryNumber(query.radius, "radius", 1, MAX_RADIUS_KM),
      available_now: query.available !== "false",
      exclude_allergen_ids: idList(queryText(query.exclude_allergens) ?? undefined, "exclude_allergens"),
      latitude,
      longitude,
    },
    parseBbox(query.bbox),
    req.user?.id,
  );

  return res.status(200).json({ data: result });
};

// GET /api/foods/mine?tab=active|completed|cancelled|expired&page&limit
export const listMyFoods = async (req: AuthenticatedRequest, res: Response) => {
  const tab = queryText(req.query.tab) ?? "active";
  if (!(tab in FOOD_POST_TABS)) {
    throw new AppError(400, `tab must be one of: ${Object.keys(FOOD_POST_TABS).join(", ")}`);
  }
  const data = await listMyFoodPosts(
    req.user!.id,
    tab as FoodPostTab,
    Math.floor(queryNumber(req.query.page, "page", 1, 10000) ?? 1),
    Math.floor(queryNumber(req.query.limit, "limit", 1, 50) ?? 10),
  );
  return res.status(200).json({ data });
};

// GET /api/foods/:id/manage (owner only)
export const getMyFood = async (req: AuthenticatedRequest, res: Response) => {
  const data = await getMyFoodPost(req.user!.id, wholeNumber(req.params.id, "id", 1, 2147483647));
  return res.status(200).json({ data });
};

// POST /api/foods/:id/cancel  { reason: FOOD_UNAVAILABLE | QUALITY_CONCERN | POSTED_BY_MISTAKE | OTHER, message? }
export const cancelFood = async (req: AuthenticatedRequest, res: Response) => {
  const foodPostId = wholeNumber(req.params.id, "id", 1, 2147483647);
  const reason = req.body?.reason;
  if (!POST_CANCEL_REASONS.includes(reason)) {
    throw new AppError(400, `reason is required, one of: ${POST_CANCEL_REASONS.join(", ")}`);
  }
  const rawMessage = req.body?.message ?? null;
  if (rawMessage !== null && typeof rawMessage !== "string") {
    throw new AppError(400, "message must be text");
  }
  const message = rawMessage?.trim() || null;
  if (message && message.length > 500) {
    throw new AppError(400, "message must be at most 500 characters");
  }
  const data = await cancelFoodPost(req.user!.id, foodPostId, { reason: reason as PostCancelReason, message });
  return res.status(200).json({ message: "Food post cancelled", data });
};

// "e12,u0,e15": keep photo 12, then the first uploaded file, then photo 15.
function photoOrder(value: unknown): PhotoSlot[] {
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(400, "photo_order must list the photos, e.g. e12,u0");
  }
  return value.split(",").map((part) => {
    const match = /^(e|u)(\d{1,10})$/.exec(part.trim());
    if (!match) throw new AppError(400, `photo_order has an invalid entry: ${part.trim()}`);
    return match[1] === "e" ? { existing: Number(match[2]) } : { upload: Number(match[2]) };
  });
}

// PATCH /api/foods/:id  (multipart/form-data; only the fields that are sent change)
//   title, description, ingredients, category_id, pickup_address_id, is_vegetarian,
//   total_quantity, quantity_unit, prepared_at, available_until,
//   allergen_ids (send it empty for "none"), photo_order + images
// Empty description, ingredients or prepared_at clear them.
export const updateFood = async (req: AuthenticatedRequest, res: Response) => {
  const foodPostId = wholeNumber(req.params.id, "id", 1, 2147483647);
  const body = req.body ?? {};
  const files = Array.isArray(req.files) ? req.files : [];
  const sent = (field: string) => body[field] !== undefined;
  const input: UpdateFoodPostInput = {};

  if (sent("title")) input.title = requiredText(body.title, "title", 200);
  if (sent("description")) input.description = optionalText(body.description, "description", 2000);
  if (sent("ingredients")) input.ingredients = optionalText(body.ingredients, "ingredients", 1000);
  if (sent("category_id")) input.category_id = wholeNumber(body.category_id, "category_id", 1, 2147483647);
  if (sent("pickup_address_id")) {
    input.pickup_address_id = wholeNumber(body.pickup_address_id, "pickup_address_id", 1, 2147483647);
  }
  if (sent("is_vegetarian")) input.is_vegetarian = trueOrFalse(body.is_vegetarian, "is_vegetarian");
  if (sent("total_quantity")) input.total_quantity = wholeNumber(body.total_quantity, "total_quantity", 1, 1000);
  if (sent("quantity_unit")) input.quantity_unit = requiredText(body.quantity_unit, "quantity_unit", 50);
  if (sent("prepared_at")) input.prepared_at = body.prepared_at ? dateTime(body.prepared_at, "prepared_at") : null;
  if (sent("available_until")) input.available_until = dateTime(body.available_until, "available_until");
  if (sent("allergen_ids")) input.allergen_ids = idList(body.allergen_ids, "allergen_ids");
  if (sent("photo_order")) input.photos = photoOrder(body.photo_order);

  const data = await updateFoodPost(req.user!.id, foodPostId, input, files);
  return res.status(200).json({
    message: data.changed.length > 0 ? "Food post updated" : "Nothing to change",
    data,
  });
};
