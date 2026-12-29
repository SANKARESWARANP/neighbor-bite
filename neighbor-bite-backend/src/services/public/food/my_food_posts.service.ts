import { col, fn } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { Address, Allergen, AuditLog, FoodCategory, FoodImage, FoodPost, Reservation, Review, User } from "../../../models";
import type { FoodPostStatus, ReservationStatus } from "../../../models";
import { expireOverduePosts, expireOverdueReservations } from "../expiry/expiry.service";
import { ratingWhere } from "../reviews/ratings";

/** The tabs on My food posts and the statuses each one shows. */
export const FOOD_POST_TABS = {
  active: ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"],
  completed: ["COMPLETED"],
  cancelled: ["CANCELLED"],
  expired: ["EXPIRED"],
} satisfies Record<string, FoodPostStatus[]>;
export type FoodPostTab = keyof typeof FOOD_POST_TABS;

const OPEN_STATUSES: FoodPostStatus[] = FOOD_POST_TABS.active;

/** Why each cancelled post was cancelled (reason code and the note to receivers), from the audit log. */
async function postCancellations(postIds: number[]) {
  const details = new Map<number, { reason: string | null; message: string | null }>();
  if (postIds.length === 0) return details;
  const logs = await AuditLog.findAll({
    where: { action: "FOOD_POST_CANCELLED", entity_type: "food_post", entity_id: postIds },
    attributes: ["entity_id", "details"],
  });
  for (const log of logs) {
    const info = (log.details ?? {}) as { reason?: unknown; message?: unknown };
    details.set(log.entity_id!, {
      reason: typeof info.reason === "string" ? info.reason : null,
      message: typeof info.message === "string" ? info.message : null,
    });
  }
  return details;
}

/** What the edit form may change right now, so the page can lock fields before the server refuses. */
export function editRules(post: FoodPost, activeReservations: number) {
  return {
    safety_locked: post.reserved_quantity + post.collected_quantity > 0,
    min_quantity: Math.max(1, post.reserved_quantity + post.collected_quantity),
    // Receivers planned around the deadline they reserved with.
    deadline_can_move_earlier: activeReservations === 0,
  };
}

async function coverImages(postIds: number[]) {
  const covers = new Map<number, string>();
  if (postIds.length === 0) return covers;
  const images = await FoodImage.findAll({
    where: { food_post_id: postIds },
    attributes: ["food_post_id", "image_url", "sort_order"],
    order: [["sort_order", "ASC"], ["food_image_id", "ASC"]],
  });
  for (const image of images) {
    if (!covers.has(image.food_post_id)) covers.set(image.food_post_id, image.image_url);
  }
  return covers;
}

/** For each post: how many reservations are waiting for pickup, and how many the post's cancellation ended. */
async function reservationCounts(postIds: number[]) {
  const counts = new Map<number, { pending: number; cancelledByPost: number }>();
  if (postIds.length === 0) return counts;
  const rows = (await Reservation.findAll({
    where: { food_post_id: postIds, status: ["ACTIVE", "CANCELLED_BY_POST"] },
    attributes: ["food_post_id", "status", [fn("COUNT", col("reservation_id")), "count"]],
    group: ["food_post_id", "status"],
    raw: true,
  })) as unknown as { food_post_id: number; status: ReservationStatus; count: string | number }[];

  for (const row of rows) {
    const entry = counts.get(row.food_post_id) ?? { pending: 0, cancelledByPost: 0 };
    if (row.status === "ACTIVE") entry.pending = Number(row.count);
    else entry.cancelledByPost = Number(row.count);
    counts.set(row.food_post_id, entry);
  }
  return counts;
}

// GET /api/foods/mine?tab=active|completed|cancelled|expired&page&limit
export async function listMyFoodPosts(ownerId: number, tab: FoodPostTab, page: number, limit: number) {
  await expireOverduePosts({ owner_id: ownerId });

  const [{ count, rows }, statusCounts] = await Promise.all([
    FoodPost.findAndCountAll({
      where: { owner_id: ownerId, status: FOOD_POST_TABS[tab] },
      attributes: [
        "food_post_id",
        "title",
        "is_vegetarian",
        "status",
        "moderation",
        "total_quantity",
        "available_quantity",
        "reserved_quantity",
        "collected_quantity",
        "quantity_unit",
        "available_until",
        "created_at",
        "updated_at",
      ],
      include: [{ model: FoodCategory, as: "category", attributes: ["food_category_id", "name"] }],
      // Active: soonest deadline first. Others: most recently changed first.
      order:
        tab === "active"
          ? [["available_until", "ASC"], ["food_post_id", "DESC"]]
          : [["updated_at", "DESC"], ["food_post_id", "DESC"]],
      limit,
      offset: (page - 1) * limit,
    }),
    FoodPost.findAll({
      where: { owner_id: ownerId },
      attributes: ["status", [fn("COUNT", col("food_post_id")), "count"]],
      group: ["status"],
      raw: true,
    }) as unknown as Promise<{ status: FoodPostStatus; count: string | number }[]>,
  ]);

  const counts = Object.fromEntries(
    (Object.keys(FOOD_POST_TABS) as FoodPostTab[]).map((name) => [
      name,
      statusCounts
        .filter((row) => (FOOD_POST_TABS[name] as FoodPostStatus[]).includes(row.status))
        .reduce((sum, row) => sum + Number(row.count), 0),
    ]),
  ) as Record<FoodPostTab, number>;

  const ids = rows.map((row) => row.food_post_id);
  const cancelledIds = rows.filter((row) => row.status === "CANCELLED").map((row) => row.food_post_id);
  const [covers, reservations, cancellations] = await Promise.all([
    coverImages(ids),
    reservationCounts(ids),
    postCancellations(cancelledIds),
  ]);

  const items = rows.map((post) => {
    const open = OPEN_STATUSES.includes(post.status);
    const reservationsFor = reservations.get(post.food_post_id);
    return {
      food_post_id: post.food_post_id,
      title: post.title,
      is_vegetarian: post.is_vegetarian,
      status: post.status,
      // HIDDEN or REMOVED by an admin (the reason stays internal).
      moderation: post.moderation,
      category: post.category ? { food_category_id: post.category.food_category_id, name: post.category.name } : null,
      quantity_unit: post.quantity_unit,
      quantities: {
        total: post.total_quantity,
        available: post.available_quantity,
        reserved: post.reserved_quantity,
        collected: post.collected_quantity,
      },
      available_until: post.available_until,
      created_at: post.created_at,
      updated_at: post.updated_at,
      cover_image_url: covers.get(post.food_post_id) ?? null,
      pending_pickups: reservationsFor?.pending ?? 0,
      cancelled_reservations: reservationsFor?.cancelledByPost ?? 0,
      /** Only for cancelled posts. */
      cancellation: cancellations.get(post.food_post_id) ?? null,
      // Completed, cancelled and expired posts are read-only.
      can_edit: open,
      can_cancel: open,
    };
  });

  return {
    items,
    tab,
    counts,
    page,
    limit,
    total: count,
    total_pages: Math.max(1, Math.ceil(count / limit)),
  };
}

type Grouped = { id: number; average?: string | number | null; count: string | number };

/** Rating as a receiver and number of completed pickups for each user. */
async function receiverStats(userIds: number[]) {
  if (userIds.length === 0) return { ratings: new Map<number, Grouped>(), pickups: new Map<number, number>() };
  const [ratings, pickups] = await Promise.all([
    Review.findAll({
      where: { reviewee_id: userIds, ...ratingWhere("RECEIVER") },
      attributes: [["reviewee_id", "id"], [fn("AVG", col("rating")), "average"], [fn("COUNT", col("review_id")), "count"]],
      group: ["reviewee_id"],
      raw: true,
    }) as unknown as Promise<Grouped[]>,
    Reservation.findAll({
      where: { receiver_id: userIds, status: "COMPLETED" },
      attributes: [["receiver_id", "id"], [fn("COUNT", col("reservation_id")), "count"]],
      group: ["receiver_id"],
      raw: true,
    }) as unknown as Promise<Grouped[]>,
  ]);
  return {
    ratings: new Map(ratings.map((row) => [Number(row.id), row])),
    pickups: new Map(pickups.map((row) => [Number(row.id), Number(row.count)])),
  };
}

/** Why each cancelled reservation was cancelled, from the audit log. */
async function cancelDetails(reservationIds: number[]) {
  const details = new Map<number, { reason: string | null; message: string | null }>();
  if (reservationIds.length === 0) return details;
  const logs = await AuditLog.findAll({
    where: { action: "RESERVATION_CANCELLED", entity_type: "reservation", entity_id: reservationIds },
    attributes: ["entity_id", "details"],
  });
  for (const log of logs) {
    const info = (log.details ?? {}) as { reason?: unknown; message?: unknown };
    details.set(log.entity_id!, {
      reason: typeof info.reason === "string" ? info.reason : null,
      message: typeof info.message === "string" ? info.message : null,
    });
  }
  return details;
}

// GET /api/foods/:id/manage (the post's owner only): the post and every reservation on it.
// A post holds at most 1000 units, so its reservations are returned in one list.
export async function getMyFoodPost(ownerId: number, foodPostId: number) {
  await expireOverduePosts({ food_post_id: foodPostId, owner_id: ownerId });
  await expireOverdueReservations({ food_post_id: foodPostId });

  const post = await FoodPost.findOne({
    where: { food_post_id: foodPostId, owner_id: ownerId },
    include: [
      { model: FoodCategory, as: "category", attributes: ["food_category_id", "name"] },
      { model: FoodImage, as: "images", attributes: ["food_image_id", "image_url", "sort_order"] },
      { model: Allergen, as: "allergens", attributes: ["allergen_id", "name"], through: { attributes: [] } },
      { model: Address, as: "pickup_address", attributes: ["label", "address_line", "city"] },
    ],
    order: [[{ model: FoodImage, as: "images" }, "sort_order", "ASC"]],
  });
  // Someone else's post looks the same as a missing one.
  if (!post) throw new AppError(404, "Food post not found");

  const reservations = await Reservation.findAll({
    where: { food_post_id: foodPostId },
    attributes: [
      "reservation_id",
      "receiver_id",
      "quantity",
      "status",
      "expires_at",
      "verified_at",
      "verified_method",
      "created_at",
      "updated_at",
    ],
    include: [{ model: User, as: "receiver", attributes: ["user_id", "display_name", "avatar_url", "status"] }],
    order: [["created_at", "DESC"], ["reservation_id", "DESC"]],
  });

  const receiverIds = [...new Set(reservations.map((row) => row.receiver_id))];
  const cancelledIds = reservations.filter((row) => row.status.startsWith("CANCELLED")).map((row) => row.reservation_id);
  const [stats, cancels, postCancel] = await Promise.all([
    receiverStats(receiverIds),
    cancelDetails(cancelledIds),
    post.status === "CANCELLED" ? postCancellations([post.food_post_id]) : null,
  ]);

  const open = OPEN_STATUSES.includes(post.status);
  const address = post.pickup_address;

  return {
    food_post_id: post.food_post_id,
    title: post.title,
    description: post.description,
    ingredients: post.ingredients,
    is_vegetarian: post.is_vegetarian,
    status: post.status,
    moderation: post.moderation,
    category: post.category ? { food_category_id: post.category.food_category_id, name: post.category.name } : null,
    quantity_unit: post.quantity_unit,
    quantities: {
      total: post.total_quantity,
      available: post.available_quantity,
      reserved: post.reserved_quantity,
      collected: post.collected_quantity,
    },
    prepared_at: post.prepared_at,
    pickup_address_id: post.pickup_address_id,
    available_until: post.available_until,
    created_at: post.created_at,
    updated_at: post.updated_at,
    images: (post.images ?? []).map((image) => ({ food_image_id: image.food_image_id, image_url: image.image_url })),
    allergens: (post.allergens ?? []).map((a) => ({ allergen_id: a.allergen_id, name: a.name })),
    pickup: address ? { label: address.label, address_line: address.address_line, city: address.city } : null,
    reservations: reservations.map((row) => {
      const receiver = row.receiver!;
      const active = receiver.status === "ACTIVE";
      const rating = stats.ratings.get(row.receiver_id);
      return {
        reservation_id: row.reservation_id,
        quantity: row.quantity,
        status: row.status,
        expires_at: row.expires_at,
        verified_at: row.verified_at,
        verified_method: row.verified_method,
        created_at: row.created_at,
        updated_at: row.updated_at,
        receiver: {
          user_id: receiver.user_id,
          display_name: active ? receiver.display_name : "Inactive user",
          avatar_url: active ? receiver.avatar_url : null,
          rating: rating?.average != null ? Math.round(Number(rating.average) * 10) / 10 : null,
          review_count: Number(rating?.count ?? 0),
          pickups: stats.pickups.get(row.receiver_id) ?? 0,
        },
        // An admin's reason can be about the receiver's account, so it isn't passed on.
        cancellation: row.status === "CANCELLED_BY_ADMIN" ? null : (cancels.get(row.reservation_id) ?? null),
        can_cancel: row.status === "ACTIVE",
      };
    }),
    /** Only for a cancelled post. */
    cancellation: postCancel?.get(post.food_post_id) ?? null,
    pending_pickups: reservations.filter((row) => row.status === "ACTIVE").length,
    can_edit: open,
    edit_rules: editRules(post, reservations.filter((row) => row.status === "ACTIVE").length),
    can_cancel: open,
  };
}
