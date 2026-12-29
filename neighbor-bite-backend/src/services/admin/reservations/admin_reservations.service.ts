// Reservation management for admins (wireframe A05): every reservation on the
// platform, today's numbers, and cancelling one.

import { col, fn, Op, QueryTypes } from "sequelize";
import type { Order, WhereOptions } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { AuditLog, FoodPost, Report, Reservation, sequelize, User } from "../../../models";
import type { ReservationStatus } from "../../../models";
import { retryOnDeadlock } from "../../../utils/deadlock";
import { DAY_MS, startOfToday } from "../../../utils/local_day";
import { utcForSql } from "../../../utils/sql_date";
import { expireOverdueReservations } from "../../public/expiry/expiry.service";
import { csvCell } from "../../public/me/stats.service";
import { notify } from "../../public/notifications/notify.service";
import { endReservation, isOpenPost } from "../../public/reservations/reservation.service";

const ALL_STATUSES: ReservationStatus[] = [
  "ACTIVE",
  "COMPLETED",
  "EXPIRED",
  "CANCELLED_BY_RECEIVER",
  "CANCELLED_BY_PROVIDER",
  "CANCELLED_BY_POST",
  "CANCELLED_BY_ADMIN",
];
export const RESERVATION_FILTERS = ["all", ...ALL_STATUSES] as const;
export type ReservationFilter = (typeof RESERVATION_FILTERS)[number];

/** When it was reserved. Days include today, in the admin's time zone. */
const PERIOD_DAYS = { all: null, today: 1, "7d": 7, "30d": 30 };
export type ReservationPeriod = keyof typeof PERIOD_DAYS;
export const RESERVATION_PERIODS = Object.keys(PERIOD_DAYS) as ReservationPeriod[];

const EXPORT_MAX = 10_000;

export interface ReservationListQuery {
  q: string | null;
  filter: ReservationFilter;
  period: ReservationPeriod;
  /** The browser's getTimezoneOffset(): minutes to add to local time to get UTC */
  tzOffset: number;
}

// ---------------------------------------------------------------------------
// Searching
// ---------------------------------------------------------------------------

/** RSV-12, FD-3 (the food post), USR-7 (either side), or part of the food's or a person's name. */
function searchWhere(q: string): WhereOptions {
  const code = /^(RSV|FD|USR)-0*(\d{1,10})$/i.exec(q);
  if (code) {
    const id = Number(code[2]);
    switch (code[1].toUpperCase()) {
      case "RSV":
        return { reservation_id: id };
      case "FD":
        return { food_post_id: id };
      default:
        return { [Op.or]: [{ receiver_id: id }, { "$food_post.owner_id$": id }] };
    }
  }
  const number = /^#?(\d{1,10})$/.exec(q);
  const pattern = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  return {
    [Op.or]: [
      ...(number ? [{ reservation_id: Number(number[1]) }] : []),
      { "$food_post.title$": { [Op.like]: pattern } },
      { "$receiver.display_name$": { [Op.like]: pattern } },
      { "$food_post.owner.display_name$": { [Op.like]: pattern } },
    ],
  };
}

/** The search and period, without the status, so the status tabs can show their counts. */
function baseWhere(query: ReservationListQuery): WhereOptions {
  const days = PERIOD_DAYS[query.period];
  const parts: WhereOptions[] = [];
  if (query.q) parts.push(searchWhere(query.q));
  if (days) {
    parts.push({ created_at: { [Op.gte]: new Date(startOfToday(query.tzOffset).getTime() - (days - 1) * DAY_MS) } });
  }
  return { [Op.and]: parts };
}

function withStatus(query: ReservationListQuery): WhereOptions {
  return { [Op.and]: [baseWhere(query), query.filter === "all" ? {} : { status: query.filter }] };
}

const PERSON = ["user_id", "display_name", "status"];
/** The food, its provider and the receiver. Without columns when only counting. */
const people = (columns = true) => [
  {
    model: FoodPost,
    as: "food_post",
    attributes: columns ? ["food_post_id", "title", "is_vegetarian", "quantity_unit", "status", "moderation"] : [],
    required: true,
    include: [{ model: User, as: "owner", attributes: columns ? PERSON : [], required: true }],
  },
  { model: User, as: "receiver", attributes: columns ? PERSON : [], required: true },
];
const NEWEST_FIRST: Order = [["created_at", "DESC"], ["reservation_id", "DESC"]];

function person(user: User) {
  return { user_id: user.user_id, display_name: user.display_name, status: user.status };
}

function summary(row: Reservation) {
  const post = row.food_post!;
  return {
    reservation_id: row.reservation_id,
    status: row.status,
    quantity: row.quantity,
    food: {
      food_post_id: post.food_post_id,
      title: post.title,
      is_vegetarian: post.is_vegetarian,
      quantity_unit: post.quantity_unit,
      status: post.status,
      moderation: post.moderation,
    },
    receiver: person(row.receiver!),
    provider: person(post.owner!),
    created_at: row.created_at,
    expires_at: row.expires_at,
    verified_at: row.verified_at,
    verified_method: row.verified_method,
  };
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

/** The tiles above the list. They don't follow the filters. */
async function todayNumbers(tzOffset: number) {
  const today = startOfToday(tzOffset);
  const week = new Date(today.getTime() - 6 * DAY_MS);
  // A cancelled reservation doesn't change again, so updated_at is when it was cancelled.
  const [row] = await sequelize.query<Record<string, number | string | null>>(
    `SELECT
       SUM(status = 'ACTIVE') AS active,
       SUM(status = 'COMPLETED' AND verified_at >= :today) AS completed,
       SUM(status = 'EXPIRED' AND expires_at >= :today) AS expired,
       SUM(status = 'CANCELLED_BY_RECEIVER' AND updated_at >= :today) AS by_receiver,
       SUM(status = 'CANCELLED_BY_PROVIDER' AND updated_at >= :today) AS by_provider,
       SUM(status = 'CANCELLED_BY_POST' AND updated_at >= :today) AS by_post,
       SUM(status = 'CANCELLED_BY_ADMIN' AND updated_at >= :today) AS by_admin,
       AVG(CASE WHEN status = 'COMPLETED' AND verified_at >= :week
                THEN TIMESTAMPDIFF(SECOND, created_at, verified_at) END) AS pickup_seconds
     FROM reservations`,
    { replacements: { today: utcForSql(today), week: utcForSql(week) }, type: QueryTypes.SELECT },
  );
  const n = (name: string) => Number(row[name] ?? 0);
  return {
    active: n("active"),
    completed_today: n("completed"),
    expired_today: n("expired"),
    cancelled_today: {
      total: n("by_receiver") + n("by_provider") + n("by_post") + n("by_admin"),
      by_receiver: n("by_receiver"),
      by_provider: n("by_provider"),
      by_post: n("by_post"),
      by_admin: n("by_admin"),
    },
    /** From reserving to collecting, over the last 7 days; null when nothing was collected */
    avg_pickup_minutes: row.pickup_seconds === null ? null : Math.round(Number(row.pickup_seconds) / 60),
  };
}

/** GET /api/admin/reservations */
export async function listAdminReservations(query: ReservationListQuery, page: number, limit: number) {
  // Overdue ones become EXPIRED first, so the statuses and counts are right.
  await expireOverdueReservations();

  const [rows, statusCounts, summaryNumbers] = await Promise.all([
    Reservation.findAll({
      where: withStatus(query),
      include: people(),
      order: NEWEST_FIRST,
      limit,
      offset: (page - 1) * limit,
      subQuery: false,
    }),
    Reservation.findAll({
      where: baseWhere(query),
      attributes: ["status", [fn("COUNT", col("Reservation.reservation_id")), "n"]],
      include: people(false),
      group: [col("Reservation.status")] as never,
      raw: true,
    }) as unknown as Promise<{ status: ReservationStatus; n: number | string }[]>,
    todayNumbers(query.tzOffset),
  ]);

  const byStatus = Object.fromEntries(ALL_STATUSES.map((status) => [status, 0])) as Record<ReservationStatus, number>;
  for (const row of statusCounts) byStatus[row.status] = Number(row.n);
  const counts = { all: Object.values(byStatus).reduce((sum, n) => sum + n, 0), ...byStatus };
  const total = counts[query.filter];

  return {
    items: rows.map(summary),
    counts,
    summary: summaryNumbers,
    page,
    limit,
    total,
    total_pages: Math.max(1, Math.ceil(total / limit)),
  };
}

/** GET /api/admin/reservations/export: the same filters, the newest 10,000. */
export async function exportReservationsCsv(adminId: number, query: ReservationListQuery, ip: string | null) {
  await expireOverdueReservations();
  const rows = await Reservation.findAll({
    where: withStatus(query),
    include: people(),
    order: NEWEST_FIRST,
    limit: EXPORT_MAX,
    subQuery: false,
  });
  await AuditLog.create({
    actor_user_id: adminId,
    action: "RESERVATIONS_EXPORTED",
    entity_type: "reservation",
    entity_id: null,
    details: { q: query.q, filter: query.filter, period: query.period, rows: rows.length },
    ip_address: ip,
  });

  const header = [
    "ID",
    "Food",
    "Food post ID",
    "Receiver",
    "Receiver ID",
    "Provider",
    "Provider ID",
    "Quantity",
    "Unit",
    "Status",
    "Reserved (UTC)",
    "Deadline (UTC)",
    "Verified by",
    "Collected (UTC)",
  ];
  const lines = rows.map((row) => {
    const { food, receiver, provider } = summary(row);
    return [
      row.reservation_id,
      food.title,
      food.food_post_id,
      receiver.display_name,
      receiver.user_id,
      provider.display_name,
      provider.user_id,
      row.quantity,
      food.quantity_unit,
      row.status,
      row.created_at.toISOString(),
      row.expires_at.toISOString(),
      row.verified_method,
      row.verified_at?.toISOString(),
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.join(","), ...lines].join("\r\n");
}

// ---------------------------------------------------------------------------
// One reservation
// ---------------------------------------------------------------------------

/** GET /api/admin/reservations/:id */
export async function getAdminReservation(id: number) {
  await expireOverdueReservations({ reservation_id: id });
  const row = await Reservation.findByPk(id, { include: people() });
  if (!row) throw new AppError(404, "Reservation not found", "NOT_FOUND");

  const actor = { model: User, as: "actor", attributes: ["display_name"] };
  const [own, postCancel, reports] = await Promise.all([
    AuditLog.findAll({
      where: { entity_type: "reservation", entity_id: id },
      include: [actor],
      order: [["audit_log_id", "DESC"]],
    }),
    // Cancelled with the whole post: the post's entry says who did it and why.
    row.status === "CANCELLED_BY_POST"
      ? AuditLog.findOne({
          where: { entity_type: "food_post", entity_id: row.food_post_id, action: "FOOD_POST_CANCELLED" },
          include: [actor],
          order: [["audit_log_id", "DESC"]],
        })
      : null,
    Report.findAll({
      where: { reservation_id: id },
      attributes: ["report_id", "category", "priority", "status", "created_at"],
      order: [["report_id", "DESC"]],
    }),
  ]);

  return {
    ...summary(row),
    // Newest first. When it was reserved is created_at; older reservations have no entry for it.
    history: [...(postCancel ? [postCancel] : []), ...own.filter((entry) => entry.action !== "RESERVATION_CREATED")].map(
      (entry) => ({
        action: entry.action,
        at: entry.created_at,
        by: entry.actor?.display_name ?? null,
        details: entry.details,
      }),
    ),
    reports: reports.map((report) => ({
      report_id: report.report_id,
      category: report.category,
      priority: report.priority,
      status: report.status,
      created_at: report.created_at,
    })),
    can_cancel: row.status === "ACTIVE",
  };
}

export const ADMIN_CANCEL_REASONS = ["SUSPICIOUS_ACTIVITY", "RULES_BROKEN", "ON_REQUEST", "OTHER"] as const;
export type AdminCancelReason = (typeof ADMIN_CANCEL_REASONS)[number];

/** What the receiver is told. */
const REASON_TEXT: Record<AdminCancelReason, string> = {
  SUSPICIOUS_ACTIVITY: "Unusual activity on your account",
  RULES_BROKEN: "It broke the community rules",
  ON_REQUEST: "You or the provider asked us to cancel it",
  OTHER: "",
};

/** POST /api/admin/reservations/:id/cancel. The note stays internal. */
export async function cancelReservationAsAdmin(
  adminId: number,
  id: number,
  input: { reason: AdminCancelReason; note: string | null },
  ip: string | null,
) {
  // One past its deadline becomes EXPIRED here, so it's refused below.
  await expireOverdueReservations({ reservation_id: id });
  const found = await Reservation.findByPk(id, { attributes: ["food_post_id"] });
  if (!found) throw new AppError(404, "Reservation not found", "NOT_FOUND");

  const cancel = () => sequelize.transaction(async (transaction) => {
    const { post, reservation } = await endReservation(id, found.food_post_id, "CANCELLED_BY_ADMIN", transaction);
    await AuditLog.create(
      {
        actor_user_id: adminId,
        action: "RESERVATION_CANCELLED",
        entity_type: "reservation",
        entity_id: id,
        details: {
          by: "admin",
          reason: input.reason,
          note: input.note,
          quantity: reservation.quantity,
          food_post_id: post.food_post_id,
          receiver_id: reservation.receiver_id,
        },
        ip_address: ip,
      },
      { transaction },
    );

    const about = { related_food_post_id: post.food_post_id, related_reservation_id: id };
    const amount = `${reservation.quantity} ${post.quantity_unit}`;
    const why = REASON_TEXT[input.reason];
    await notify(
      [
        {
          user_id: reservation.receiver_id,
          type: "YOUR_RESERVATION_CANCELLED_BY_ADMIN",
          title: "Your reservation was cancelled",
          message: `The NeighborBite team cancelled your reservation of ${amount} of ${post.title}.${why && ` Reason: ${why}.`} Please don't go to collect it.`,
          ...about,
        },
        // The provider isn't told why: it can be about the receiver's account.
        {
          user_id: post.owner_id,
          type: "RESERVATION_CANCELLED_BY_ADMIN",
          title: "A reservation on your post was cancelled",
          message: `The NeighborBite team cancelled a reservation of ${amount} on ${post.title}.${
            isOpenPost(post) ? " The food is available to others again." : ""
          }`,
          ...about,
        },
      ],
      transaction,
    );
    return {
      reservation_id: id,
      status: reservation.status,
      available_quantity: post.available_quantity,
      post_status: post.status,
    };
  });
  return retryOnDeadlock(cancel);
}
