import { col, fn, literal, Op, where as sqlWhere } from "sequelize";
import type { Order, WhereOptions } from "sequelize";
import { Address, FoodCategory, FoodImage, FoodPost, Review, User, UserPreference } from "../../../models";
import type { FoodPostStatus } from "../../../models";

export type FeedSort = "nearest" | "recent" | "deadline" | "quantity";
export type VegFilter = "all" | "veg" | "nonveg";

/** What the client asked for. Anything left out falls back to the user's saved preferences. */
export interface FeedQuery {
  q: string | null;
  category_ids: number[];
  veg: VegFilter | null;
  radius_km: number | null;
  available_now: boolean;
  exclude_allergen_ids: number[];
  sort: FeedSort;
  page: number;
  limit: number;
  /** A location sent by the device; otherwise the viewer's default address is used. */
  latitude: number | null;
  longitude: number | null;
}

export const DEFAULT_RADIUS_KM = 5;
export const MAX_RADIUS_KM = 25;

const SHOW_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];
const AVAILABLE_NOW_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED"];

export interface Origin {
  latitude: number;
  longitude: number;
  source: "device" | "address";
  label: string | null;
}

// The viewer's location: the device's position if sent, else their default
// saved address (or any saved address that has a map location).
export async function findOrigin(
  device: { latitude: number | null; longitude: number | null },
  viewerId?: number,
): Promise<Origin | null> {
  if (device.latitude !== null && device.longitude !== null) {
    return { latitude: device.latitude, longitude: device.longitude, source: "device", label: null };
  }
  if (!viewerId) return null;

  const address = await Address.findOne({
    where: { user_id: viewerId, latitude: { [Op.ne]: null }, longitude: { [Op.ne]: null } },
    order: [
      ["is_default", "DESC"],
      ["address_id", "ASC"],
    ],
  });
  if (!address) return null;

  return {
    latitude: Number(address.latitude),
    longitude: Number(address.longitude),
    source: "address",
    label: address.label || address.city || address.address_line,
  };
}

// Great-circle distance in km from the origin to the post's approximate spot.
// The inputs are numbers we parsed ourselves, so inlining them is safe.
function distanceSql(origin: Origin) {
  const lat = origin.latitude.toFixed(7);
  const lng = origin.longitude.toFixed(7);
  return `(6371 * ACOS(LEAST(1, GREATEST(-1,
    COS(RADIANS(${lat})) * COS(RADIANS(FoodPost.approximate_latitude))
      * COS(RADIANS(FoodPost.approximate_longitude) - RADIANS(${lng}))
    + SIN(RADIANS(${lat})) * SIN(RADIANS(FoodPost.approximate_latitude))))))`;
}

function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// GET /api/foods
export async function listFoodPosts(query: FeedQuery, viewerId?: number) {
  const [origin, preferences] = await Promise.all([
    findOrigin(query, viewerId),
    viewerId ? UserPreference.findByPk(viewerId) : null,
  ]);

  // Saved preferences are the defaults; the query overrides them.
  const savedRadius = preferences?.search_radius_km != null ? Number(preferences.search_radius_km) : null;
  const radiusKm = query.radius_km ?? savedRadius ?? DEFAULT_RADIUS_KM;
  const savedVeg: VegFilter =
    preferences?.is_vegetarian === true ? "veg" : preferences?.is_vegetarian === false ? "nonveg" : "all";
  const veg = query.veg ?? savedVeg;
  // "Nearest" needs a location; without one, show the newest first.
  const sort: FeedSort = query.sort === "nearest" && !origin ? "recent" : query.sort;

  const conditions: WhereOptions[] = [
    { status: query.available_now ? AVAILABLE_NOW_STATUSES : SHOW_STATUSES },
    { available_until: { [Op.gt]: new Date() } },
  ];
  if (query.available_now) conditions.push({ available_quantity: { [Op.gt]: 0 } });
  if (veg !== "all") conditions.push({ is_vegetarian: veg === "veg" });
  if (query.category_ids.length > 0) conditions.push({ category_id: query.category_ids });

  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`;
    conditions.push({
      [Op.or]: [
        { title: { [Op.like]: pattern } },
        { description: { [Op.like]: pattern } },
        { ingredients: { [Op.like]: pattern } },
      ],
    });
  }

  if (query.exclude_allergen_ids.length > 0) {
    conditions.push(
      literal(`NOT EXISTS (SELECT 1 FROM food_post_allergens fpa
        WHERE fpa.food_post_id = FoodPost.food_post_id
        AND fpa.allergen_id IN (${query.exclude_allergen_ids.join(",")}))`),
    );
  }

  const distance = origin ? distanceSql(origin) : null;
  if (distance) {
    conditions.push(sqlWhere(literal(distance), { [Op.lte]: radiusKm }));
  }

  const firstOrder = {
    nearest: [literal(distance ?? "0"), "ASC"],
    recent: ["created_at", "DESC"],
    deadline: ["available_until", "ASC"],
    quantity: ["available_quantity", "DESC"],
  }[sort];
  // The id breaks ties so pages never repeat or skip a post.
  const order = [firstOrder, ["food_post_id", "DESC"]] as Order;

  const { count, rows } = await FoodPost.findAndCountAll({
    where: { [Op.and]: conditions },
    attributes: [
      "food_post_id",
      "owner_id",
      "title",
      "is_vegetarian",
      "status",
      "total_quantity",
      "available_quantity",
      "reserved_quantity",
      "collected_quantity",
      "quantity_unit",
      "prepared_at",
      "available_until",
      "created_at",
      ...(distance ? [[literal(distance), "distance_km"] as [ReturnType<typeof literal>, string]] : []),
    ],
    include: [
      { model: FoodCategory, as: "category", attributes: ["food_category_id", "name"] },
      // Posts from deactivated, suspended or deleted users are hidden.
      { model: User, as: "owner", attributes: ["user_id", "display_name", "avatar_url"], where: { status: "ACTIVE" } },
    ],
    order,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });

  const postIds = rows.map((post) => post.food_post_id);
  const ownerIds = [...new Set(rows.map((post) => post.owner_id))];

  const [images, ratings] = await Promise.all([
    postIds.length
      ? FoodImage.findAll({
          where: { food_post_id: postIds },
          attributes: ["food_post_id", "image_url", "sort_order"],
          order: [["sort_order", "ASC"]],
        })
      : [],
    ownerIds.length
      ? (Review.findAll({
          where: { reviewee_id: ownerIds },
          attributes: ["reviewee_id", [fn("AVG", col("rating")), "average"], [fn("COUNT", col("review_id")), "count"]],
          group: ["reviewee_id"],
          raw: true,
        }) as unknown as Promise<{ reviewee_id: number; average: string | number; count: string | number }[]>)
      : [],
  ]);

  const coverByPost = new Map<number, string>();
  for (const image of images) {
    if (!coverByPost.has(image.food_post_id)) coverByPost.set(image.food_post_id, image.image_url);
  }
  const ratingByOwner = new Map(ratings.map((r) => [r.reviewee_id, r]));

  const items = rows.map((post) => {
    const { owner, category, owner_id, ...plain } = post.get({ plain: true }) as FoodPost & {
      distance_km?: string | number | null;
    };
    const rating = ratingByOwner.get(owner_id);
    return {
      ...plain,
      distance_km: plain.distance_km != null ? Math.round(Number(plain.distance_km) * 10) / 10 : null,
      category: category ? { food_category_id: category.food_category_id, name: category.name } : null,
      cover_image_url: coverByPost.get(post.food_post_id) ?? null,
      provider: {
        user_id: owner!.user_id,
        display_name: owner!.display_name,
        avatar_url: owner!.avatar_url,
        rating: rating ? Math.round(Number(rating.average) * 10) / 10 : null,
        review_count: rating ? Number(rating.count) : 0,
      },
      is_mine: owner_id === viewerId,
    };
  });

  return {
    items,
    page: query.page,
    limit: query.limit,
    total: count,
    total_pages: Math.max(1, Math.ceil(count / query.limit)),
    origin: origin && { source: origin.source, label: origin.label },
    // The filters actually applied, so the page can show them.
    filters: {
      q: query.q,
      category_ids: query.category_ids,
      veg,
      radius_km: origin ? radiusKm : null,
      available_now: query.available_now,
      exclude_allergen_ids: query.exclude_allergen_ids,
      sort,
    },
  };
}

/** Distance in km between two points (haversine), rounded to 0.1 km. */
export function distanceKm(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(to.latitude - from.latitude);
  const dLng = rad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a))) * 10) / 10;
}
