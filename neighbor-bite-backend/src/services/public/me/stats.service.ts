import { col, fn, Op } from "sequelize";
import { FoodCategory, FoodPost, Reservation, Review, User } from "../../../models";
import type { FoodPostStatus, ReservationStatus } from "../../../models";
import { expireOverduePosts, expireOverdueReservations } from "../expiry/expiry.service";
import { ratingWhere } from "../reviews/ratings";

export const STATS_PERIODS = ["6m", "year", "all"] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];
const CLOSED_STATUSES: FoodPostStatus[] = ["COMPLETED", "EXPIRED", "CANCELLED"];
/** "All time" charts show at most this many months (the most recent ones). */
const MAX_MONTHS = 24;
const RECENT = 5;

// ----- Periods, in the viewer's time zone -----
// tzOffset is JavaScript's getTimezoneOffset(): minutes to add to local time to get UTC.

interface Month {
  key: string; // "2026-12"
  start: Date;
  end: Date;
}

function localParts(tzOffset: number, at = Date.now()) {
  const local = new Date(at - tzOffset * 60 * 1000); // its UTC fields are the viewer's local fields
  return {
    y: local.getUTCFullYear(),
    m: local.getUTCMonth(),
    d: local.getUTCDate(),
    h: local.getUTCHours(),
    min: local.getUTCMinutes(),
  };
}

/** Local midnight on the 1st of month m (may be out of range: Date.UTC rolls it over). */
function monthStart(y: number, m: number, tzOffset: number) {
  return new Date(Date.UTC(y, m, 1) + tzOffset * 60 * 1000);
}

function monthKey(date: Date, tzOffset: number) {
  const { y, m } = localParts(tzOffset, date.getTime());
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * The period's start (null for all time), the previous period of the same
 * length to compare against, and its months for the charts.
 */
function periodRange(period: StatsPeriod, tzOffset: number, firstActivity: Date | null) {
  const { y, m, d, h, min } = localParts(tzOffset);
  const now = new Date();
  let start: Date | null;
  let previous: { start: Date; end: Date } | null;

  if (period === "6m") {
    start = monthStart(y, m - 5, tzOffset);
    previous = { start: monthStart(y, m - 11, tzOffset), end: start };
  } else if (period === "year") {
    start = monthStart(y, 0, tzOffset);
    // The same stretch of last year: 1 January to today's date and time.
    previous = {
      start: monthStart(y - 1, 0, tzOffset),
      end: new Date(Date.UTC(y - 1, m, d, h, min) + tzOffset * 60 * 1000),
    };
  } else {
    start = null;
    previous = null;
  }

  // Months for the charts: from the period's start (or the first activity) to now.
  const from = start ?? firstActivity ?? now;
  const first = localParts(tzOffset, from.getTime());
  let count = (y - first.y) * 12 + (m - first.m) + 1;
  count = Math.max(1, Math.min(count, MAX_MONTHS));
  const months: Month[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const begin = monthStart(y, m - i, tzOffset);
    months.push({ key: monthKey(begin, tzOffset), start: begin, end: monthStart(y, m - i + 1, tzOffset) });
  }

  return { start, previous, months };
}

function since(start: Date | null) {
  return start ? { created_at: { [Op.gte]: start } } : {};
}

/** Adds each row's value to its month; rows outside the chart's months are left out. */
function perMonth<T>(months: Month[], rows: T[], at: (row: T) => Date | null, value: (row: T) => number) {
  const totals = new Map(months.map((month) => [month.key, 0]));
  for (const row of rows) {
    const date = at(row);
    if (!date) continue;
    const month = months.find((mo) => date >= mo.start && date < mo.end);
    if (month) totals.set(month.key, totals.get(month.key)! + value(row));
  }
  return months.map((month) => ({ month: month.key, value: totals.get(month.key)! }));
}

const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);

// ----- Donations: the viewer as a provider -----

async function donationRows(ownerId: number, period: StatsPeriod, tzOffset: number) {
  await expireOverduePosts({ owner_id: ownerId });

  const first = (await FoodPost.findOne({
    where: { owner_id: ownerId },
    attributes: [[fn("MIN", col("created_at")), "first"]],
    raw: true,
  })) as unknown as { first: Date | string | null } | null;
  const range = periodRange(period, tzOffset, first?.first ? new Date(first.first) : null);

  // Everything is counted for the posts created in the period.
  const posts = await FoodPost.findAll({
    where: { owner_id: ownerId, ...since(range.start) },
    attributes: [
      "food_post_id",
      "title",
      "is_vegetarian",
      "status",
      "total_quantity",
      "collected_quantity",
      "quantity_unit",
      "created_at",
      "updated_at",
    ],
    include: [{ model: FoodCategory, as: "category", attributes: ["name"] }],
    order: [["created_at", "DESC"]],
  });
  const pickups = posts.length
    ? await Reservation.findAll({
        where: { food_post_id: posts.map((p) => p.food_post_id), status: "COMPLETED" },
        attributes: ["food_post_id", "receiver_id", "quantity", "verified_at"],
        raw: true,
      })
    : [];

  return { range, posts, pickups };
}

// GET /api/me/stats/donations?period&tz_offset
export async function getDonationStats(ownerId: number, period: StatsPeriod, tzOffset: number) {
  const { range, posts, pickups } = await donationRows(ownerId, period, tzOffset);

  const [previousPosts, rating] = await Promise.all([
    range.previous
      ? FoodPost.count({
          where: { owner_id: ownerId, created_at: { [Op.gte]: range.previous.start, [Op.lt]: range.previous.end } },
        })
      : null,
    Review.findOne({
      where: { reviewee_id: ownerId, ...ratingWhere("PROVIDER") },
      attributes: [
        [fn("AVG", col("rating")), "average"],
        [fn("COUNT", col("review_id")), "count"],
      ],
      raw: true,
    }) as unknown as Promise<{ average: string | number | null; count: string | number } | null>,
  ]);

  const byStatus = (statuses: FoodPostStatus[]) => posts.filter((p) => statuses.includes(p.status));
  const notCollected = (rows: FoodPost[]) => sum(rows, (p) => p.total_quantity - p.collected_quantity);
  const shared = sum(posts, (p) => p.total_quantity);
  const collected = sum(posts, (p) => p.collected_quantity);

  // Collected units per category, largest first.
  const categories = new Map<string, number>();
  for (const post of posts) {
    const name = post.category?.name ?? "Other";
    categories.set(name, (categories.get(name) ?? 0) + post.collected_quantity);
  }

  const receiversByPost = new Map<number, Set<number>>();
  for (const pickup of pickups) {
    const set = receiversByPost.get(pickup.food_post_id) ?? new Set<number>();
    set.add(pickup.receiver_id);
    receiversByPost.set(pickup.food_post_id, set);
  }

  return {
    period,
    totals: {
      posts: posts.length,
      /** null for "all time": there is no previous period. */
      previous_posts: previousPosts,
      shared,
      collected,
      /** Units that were never collected, by why. */
      not_collected: {
        cancelled: notCollected(byStatus(["CANCELLED"])),
        expired: notCollected(byStatus(["EXPIRED"])),
        /** Still on active posts: may yet be collected. */
        open: notCollected(byStatus(OPEN_STATUSES)),
      },
      people_helped: new Set(pickups.map((p) => p.receiver_id)).size,
      /** All-time rating from receivers. */
      rating: rating?.average != null ? Math.round(Number(rating.average) * 10) / 10 : null,
      review_count: Number(rating?.count ?? 0),
    },
    /** Units collected per month, by pickup date. */
    monthly: perMonth(range.months, pickups, (p) => (p.verified_at ? new Date(p.verified_at) : null), (p) => p.quantity),
    by_category: [...categories.entries()]
      .map(([name, value]) => ({ name, value }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value),
    /** The most recently finished posts. */
    recent: posts
      .filter((p) => CLOSED_STATUSES.includes(p.status))
      .sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime())
      .slice(0, RECENT)
      .map((p) => ({
        food_post_id: p.food_post_id,
        title: p.title,
        is_vegetarian: p.is_vegetarian,
        status: p.status,
        quantity_unit: p.quantity_unit,
        shared: p.total_quantity,
        collected: p.collected_quantity,
        receivers: receiversByPost.get(p.food_post_id)?.size ?? 0,
        closed_at: p.updated_at,
      })),
  };
}

export function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  // Quote everything that could break the row, and stop spreadsheets reading text as a formula.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) || safe !== text ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function localDateTime(date: Date, tzOffset: number) {
  const { y, m, d, h, min } = localParts(tzOffset, date.getTime());
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${y}-${pad(m + 1)}-${pad(d)} ${pad(h)}:${pad(min)}`;
}

// GET /api/me/stats/donations/export?period&tz_offset: every post in the period, as CSV.
export async function exportDonationsCsv(ownerId: number, period: StatsPeriod, tzOffset: number) {
  const { posts, pickups } = await donationRows(ownerId, period, tzOffset);
  const receivers = new Map<number, Set<number>>();
  for (const pickup of pickups) {
    const set = receivers.get(pickup.food_post_id) ?? new Set<number>();
    set.add(pickup.receiver_id);
    receivers.set(pickup.food_post_id, set);
  }
  const header = ["Posted", "Food", "Category", "Type", "Shared", "Collected", "Unit", "Receivers", "Status"];
  const rows = posts.map((p) => [
    localDateTime(p.created_at, tzOffset),
    p.title,
    p.category?.name ?? "",
    p.is_vegetarian ? "Veg" : "Non-veg",
    p.total_quantity,
    p.collected_quantity,
    p.quantity_unit,
    receivers.get(p.food_post_id)?.size ?? 0,
    p.status,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ----- Collections: the viewer as a receiver -----

const CANCELLED: ReservationStatus[] = [
  "CANCELLED_BY_RECEIVER",
  "CANCELLED_BY_PROVIDER",
  "CANCELLED_BY_POST",
  "CANCELLED_BY_ADMIN",
];

// GET /api/me/stats/collections?period&tz_offset
export async function getCollectionStats(receiverId: number, period: StatsPeriod, tzOffset: number) {
  await expireOverdueReservations({ receiver_id: receiverId });

  const first = (await Reservation.findOne({
    where: { receiver_id: receiverId },
    attributes: [[fn("MIN", col("created_at")), "first"]],
    raw: true,
  })) as unknown as { first: Date | string | null } | null;
  const range = periodRange(period, tzOffset, first?.first ? new Date(first.first) : null);

  // Everything is counted for the reservations made in the period.
  const reservations = await Reservation.findAll({
    where: { receiver_id: receiverId, ...since(range.start) },
    attributes: ["reservation_id", "quantity", "status", "verified_at", "verified_method", "expires_at", "updated_at"],
    include: [
      {
        model: FoodPost,
        as: "food_post",
        attributes: ["food_post_id", "title", "quantity_unit"],
        include: [{ model: User, as: "owner", attributes: ["display_name", "status"] }],
      },
    ],
  });

  const withStatus = (statuses: ReservationStatus[]) => reservations.filter((r) => statuses.includes(r.status));
  const completed = withStatus(["COMPLETED"]);
  const expired = withStatus(["EXPIRED"]);
  const judged = completed.length + expired.length;

  const at = (r: Reservation) =>
    r.status === "COMPLETED" ? (r.verified_at ?? r.updated_at) : r.status === "EXPIRED" ? r.expires_at : r.updated_at;

  return {
    period,
    totals: {
      reservations: reservations.length,
      active: withStatus(["ACTIVE"]).length,
      collected: completed.length,
      collected_units: sum(completed, (r) => r.quantity),
      cancelled: {
        by_you: withStatus(["CANCELLED_BY_RECEIVER"]).length,
        by_provider: withStatus(["CANCELLED_BY_PROVIDER"]).length,
        with_post: withStatus(["CANCELLED_BY_POST"]).length,
        by_team: withStatus(["CANCELLED_BY_ADMIN"]).length,
      },
      missed: expired.length,
      /**
       * Collected ÷ (collected + missed), as a whole percentage. Cancelling
       * before the deadline doesn't count against it. null until there is a
       * pickup or a missed one.
       */
      reliability: judged > 0 ? Math.round((completed.length / judged) * 100) : null,
    },
    /** Pickups per month, by pickup date. */
    monthly: perMonth(range.months, completed, (r) => r.verified_at, () => 1),
    /** The most recently finished reservations. */
    recent: reservations
      .filter((r) => r.status === "COMPLETED" || r.status === "EXPIRED" || CANCELLED.includes(r.status))
      .sort((a, b) => at(b).getTime() - at(a).getTime())
      .slice(0, RECENT)
      .map((r) => {
        const owner = r.food_post?.owner;
        return {
          reservation_id: r.reservation_id,
          title: r.food_post?.title ?? "",
          quantity: r.quantity,
          quantity_unit: r.food_post?.quantity_unit ?? "",
          provider: owner && owner.status === "ACTIVE" ? owner.display_name : "Inactive user",
          status: r.status,
          at: at(r),
          verified_method: r.verified_method,
        };
      }),
  };
}
