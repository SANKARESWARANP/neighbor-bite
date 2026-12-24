import { col, fn, Op } from "sequelize";
import { FoodPost, Reservation } from "../../../models";
import type { FoodPostStatus } from "../../../models";
import { expireOverduePosts } from "../expiry/expiry.service";
import { countNearbyFood } from "../food/food_feed.service";
import { listMyReservations } from "../reservations/my_reservations.service";

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];
const DAY_MS = 24 * 60 * 60 * 1000;
/** Active posts shown on the dashboard; the rest are on My food posts. */
const POSTS_SHOWN = 3;

/**
 * Midnight at the start of this month and of the day 6 days ago, in the
 * viewer's time zone. tzOffset is JavaScript's getTimezoneOffset(): minutes to
 * add to local time to get UTC (India is -330).
 */
function localStarts(tzOffset: number) {
  const offsetMs = tzOffset * 60 * 1000;
  const local = new Date(Date.now() - offsetMs); // its UTC fields are the viewer's local fields
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  return {
    month: new Date(Date.UTC(y, m, 1) + offsetMs),
    week: new Date(Date.UTC(y, m, d) - 6 * DAY_MS + offsetMs),
  };
}

// GET /api/dashboard/summary: both roles in one view.
//   nearby       - food the viewer could reserve now (same filters as Find food)
//   my_posts     - the viewer's active posts, as a provider
//   reservations - the viewer's active reservations, as a receiver
//   donations    - food collected from the viewer's posts
export async function getDashboardSummary(
  userId: number,
  device: { latitude: number | null; longitude: number | null },
  tzOffset: number,
) {
  await expireOverduePosts({ owner_id: userId });
  const starts = localStarts(tzOffset);
  // Collected reservations on the viewer's own posts.
  const donatedWhere = { status: "COMPLETED" as const };
  const ownPost = { model: FoodPost, as: "food_post", attributes: [], where: { owner_id: userId }, required: true };

  const [nearby, activePosts, postsEver, reservations, donated, donatedThisMonth, recentPickups] = await Promise.all([
    countNearbyFood(device, userId),
    FoodPost.findAll({
      where: { owner_id: userId, status: OPEN_STATUSES },
      attributes: [
        "food_post_id",
        "title",
        "status",
        "quantity_unit",
        "total_quantity",
        "available_quantity",
        "reserved_quantity",
        "collected_quantity",
        "available_until",
      ],
      order: [["available_until", "ASC"], ["food_post_id", "DESC"]],
    }),
    FoodPost.count({ where: { owner_id: userId } }),
    // Also marks the viewer's overdue reservations as expired.
    listMyReservations(userId, "active", 1, 1),
    Reservation.findOne({
      where: donatedWhere,
      attributes: [
        [fn("COUNT", col("Reservation.reservation_id")), "pickups"],
        [fn("COALESCE", fn("SUM", col("Reservation.quantity")), 0), "units"],
      ],
      include: [ownPost],
      raw: true,
    }) as unknown as Promise<{ pickups: string | number; units: string | number } | null>,
    Reservation.count({
      where: { ...donatedWhere, verified_at: { [Op.gte]: starts.month } },
      include: [ownPost],
    }),
    Reservation.findAll({
      where: { ...donatedWhere, verified_at: { [Op.gte]: starts.week } },
      attributes: ["verified_at", "quantity"],
      include: [ownPost],
      order: [["verified_at", "ASC"]],
      raw: true,
    }),
  ]);

  const shown = activePosts.slice(0, POSTS_SHOWN);
  const pendingRows = activePosts.length
    ? ((await Reservation.findAll({
        where: { food_post_id: activePosts.map((p) => p.food_post_id), status: "ACTIVE" },
        attributes: ["food_post_id", [fn("COUNT", col("reservation_id")), "count"]],
        group: ["food_post_id"],
        raw: true,
      })) as unknown as { food_post_id: number; count: string | number }[])
    : [];
  const pending = new Map(pendingRows.map((row) => [row.food_post_id, Number(row.count)]));

  const reservationsEver = Object.values(reservations.counts).reduce((sum, n) => sum + n, 0);

  return {
    nearby,
    my_posts: {
      active: activePosts.length,
      pending_pickups: [...pending.values()].reduce((sum, n) => sum + n, 0),
      items: shown.map((post) => ({
        food_post_id: post.food_post_id,
        title: post.title,
        status: post.status,
        quantity_unit: post.quantity_unit,
        quantities: {
          total: post.total_quantity,
          available: post.available_quantity,
          reserved: post.reserved_quantity,
          collected: post.collected_quantity,
        },
        available_until: post.available_until,
        pending_pickups: pending.get(post.food_post_id) ?? 0,
      })),
    },
    reservations: {
      active: reservations.counts.active,
      /** The one to collect soonest. */
      next: reservations.items[0] ?? null,
    },
    donations: {
      pickups: Number(donated?.pickups ?? 0),
      units: Number(donated?.units ?? 0),
      pickups_this_month: donatedThisMonth,
      /** Pickups since midnight 6 days ago (viewer's time), for the 7-day chart. */
      recent: recentPickups.map((row) => ({ verified_at: row.verified_at, quantity: row.quantity })),
    },
    /** Never posted or reserved anything yet: the page shows a welcome instead. */
    is_new: postsEver === 0 && reservationsEver === 0,
  };
}
