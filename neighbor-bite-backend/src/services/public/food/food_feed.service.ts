import { col, fn, literal, Op, where as sqlWhere } from "sequelize";
import type { Order, WhereOptions } from "sequelize";
import { Address, FoodCategory, FoodImage, FoodPost, Review, User, UserPreference } from "../../../models";
import type { FoodPostStatus } from "../../../models";
import { ratingWhere } from "../reviews/ratings";

export type FeedSort = "nearest" | "recent" | "deadline" | "quantity";
export type VegFilter = "all" | "veg" | "nonveg";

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

/**
 * The feed's filters as SQL conditions, after the viewer's saved preferences.
 * Shared by the feed and the dashboard's "food nearby" count, so they agree.
 */
async function feedFilters(
  query: Omit<FeedQuery, "page" | "limit">,
  viewerId?: number,
  options: { withinRadius?: boolean } = {},
) {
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
    // Hidden or removed by an admin.
    { moderation: null },
    { available_until: { [Op.gt]: new Date() } },
  ];
  // Providers this viewer chose to hide (when reporting their food).
  if (viewerId) {
    conditions.push({
      owner_id: { [Op.notIn]: literal(`(SELECT provider_id FROM hidden_providers WHERE user_id = ${Number(viewerId)})`) },
    });
  }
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
  // The map searches the area on screen instead of a radius.
  if (distance && options.withinRadius !== false) {
    conditions.push(sqlWhere(literal(distance), { [Op.lte]: radiusKm }));
  }

  return { origin, radiusKm, veg, sort, distance, conditions };
}

// GET /api/foods
export async function listFoodPosts(query: FeedQuery, viewerId?: number) {
  const { origin, radiusKm, veg, sort, distance, conditions } = await feedFilters(query, viewerId);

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
          where: { reviewee_id: ownerIds, ...ratingWhere("PROVIDER") },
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

/**
 * How much food the viewer could reserve right now: the posts within their
 * radius that still have units available (same filters and saved preferences
 * as GET /api/foods), leaving out their own posts.
 */
export async function countNearbyFood(
  device: { latitude: number | null; longitude: number | null },
  viewerId: number,
) {
  const { origin, radiusKm, conditions } = await feedFilters(
    {
      q: null,
      category_ids: [],
      veg: null,
      radius_km: null,
      available_now: true,
      exclude_allergen_ids: [],
      sort: "nearest",
      latitude: device.latitude,
      longitude: device.longitude,
    },
    viewerId,
  );
  const totals = (await FoodPost.findOne({
    where: { [Op.and]: [...conditions, { owner_id: { [Op.ne]: viewerId } }] },
    attributes: [
      [fn("COUNT", col("FoodPost.food_post_id")), "posts"],
      [fn("COALESCE", fn("SUM", col("FoodPost.available_quantity")), 0), "units"],
    ],
    include: [{ model: User, as: "owner", attributes: [], where: { status: "ACTIVE" } }],
    raw: true,
  })) as unknown as { posts: string | number; units: string | number } | null;

  return {
    posts: Number(totals?.posts ?? 0),
    units: Number(totals?.units ?? 0),
    radius_km: origin ? radiusKm : null,
    origin: origin && { source: origin.source, label: origin.label },
  };
}

/** The map's visible area, in degrees. */
export interface Bbox {
  min_lng: number;
  min_lat: number;
  max_lng: number;
  max_lat: number;
}

export const MAP_LIMIT = 300;

/**
 * GET /api/foods/map: the posts to pin on the map, with the feed's filters.
 * With a bbox, the posts inside that area (the radius is not applied). Without
 * one (the first load), the posts within the viewer's radius, so the page can
 * fit the map to them. Only the approximate spot (about 1 km) is ever sent.
 */
export async function listMapPosts(query: Omit<FeedQuery, "page" | "limit" | "sort">, bbox: Bbox | null, viewerId?: number) {
  const { origin, radiusKm, veg, distance, conditions } = await feedFilters(
    { ...query, sort: "nearest" },
    viewerId,
    { withinRadius: bbox === null },
  );

  const where: WhereOptions[] = [
    ...conditions,
    { approximate_latitude: { [Op.ne]: null } },
    { approximate_longitude: { [Op.ne]: null } },
  ];
  if (bbox) {
    where.push(
      { approximate_latitude: { [Op.between]: [bbox.min_lat, bbox.max_lat] } },
      { approximate_longitude: { [Op.between]: [bbox.min_lng, bbox.max_lng] } },
    );
  }

  const ownerFilter = { model: User, as: "owner", where: { status: "ACTIVE" } } as const;
  const [total, rows] = await Promise.all([
    FoodPost.count({ where: { [Op.and]: where }, include: [{ ...ownerFilter, attributes: [] }] }),
    FoodPost.findAll({
      where: { [Op.and]: where },
      attributes: [
        "food_post_id",
        "owner_id",
        "title",
        "is_vegetarian",
        "status",
        "total_quantity",
        "available_quantity",
        "quantity_unit",
        "available_until",
        "approximate_latitude",
        "approximate_longitude",
        ...(distance ? [[literal(distance), "distance_km"] as [ReturnType<typeof literal>, string]] : []),
      ],
      include: [
        { model: FoodCategory, as: "category", attributes: ["food_category_id", "name"] },
        { ...ownerFilter, attributes: ["user_id", "display_name"] },
      ],
      // Nearest first when we know where the viewer is, else the newest.
      order: [distance ? [literal(distance), "ASC"] : ["created_at", "DESC"], ["food_post_id", "DESC"]] as Order,
      limit: MAP_LIMIT,
    }),
  ]);

  const postIds = rows.map((post) => post.food_post_id);
  const images = postIds.length
    ? await FoodImage.findAll({
        where: { food_post_id: postIds },
        attributes: ["food_post_id", "image_url", "sort_order"],
        order: [["sort_order", "ASC"]],
      })
    : [];
  const coverByPost = new Map<number, string>();
  for (const image of images) {
    if (!coverByPost.has(image.food_post_id)) coverByPost.set(image.food_post_id, image.image_url);
  }

  const items = rows.map((post) => {
    const plain = post.get({ plain: true }) as FoodPost & { distance_km?: string | number | null };
    return {
      food_post_id: plain.food_post_id,
      title: plain.title,
      is_vegetarian: plain.is_vegetarian,
      status: plain.status,
      total_quantity: plain.total_quantity,
      available_quantity: plain.available_quantity,
      quantity_unit: plain.quantity_unit,
      available_until: plain.available_until,
      category: plain.category ? { food_category_id: plain.category.food_category_id, name: plain.category.name } : null,
      cover_image_url: coverByPost.get(plain.food_post_id) ?? null,
      provider: { display_name: plain.owner!.display_name },
      // Stored already rounded to about 1 km when the post was made.
      latitude: Number(plain.approximate_latitude),
      longitude: Number(plain.approximate_longitude),
      distance_km: plain.distance_km != null ? Math.round(Number(plain.distance_km) * 10) / 10 : null,
      is_mine: plain.owner_id === viewerId,
    };
  });

  return {
    items,
    total,
    truncated: total > items.length,
    // The viewer's own location, to centre the map; only ever sent to them.
    origin: origin && {
      source: origin.source,
      label: origin.label,
      latitude: origin.latitude,
      longitude: origin.longitude,
    },
    filters: {
      q: query.q,
      category_ids: query.category_ids,
      veg,
      radius_km: origin ? radiusKm : null,
      available_now: query.available_now,
      exclude_allergen_ids: query.exclude_allergen_ids,
    },
  };
}
