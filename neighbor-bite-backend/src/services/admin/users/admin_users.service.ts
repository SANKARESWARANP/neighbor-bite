// User management for admins (wireframe A02): the list, one user's details,
// their contact details (audit-logged) and a CSV export.

import { col, fn, literal, Op, QueryTypes } from "sequelize";
import type { Order, WhereOptions } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { AuditLog, FoodPost, RefreshToken, Reservation, Review, sequelize, User, UserSuspension } from "../../../models";
import { csvCell } from "../../public/me/stats.service";
import { utcForSql } from "../../../utils/sql_date";

export const USER_FILTERS = ["all", "active", "suspended", "flagged"] as const;
export type UserFilter = (typeof USER_FILTERS)[number];
export const USER_SORTS = ["newest", "reports", "no_shows"] as const;
export type UserSort = (typeof USER_SORTS)[number];

// ---------------------------------------------------------------------------
// Automatic flags. A flag only points an admin at an account; it never
// suspends anyone by itself.
// ---------------------------------------------------------------------------

export const FLAG_RULES = {
  /** Reservations made within one clock hour, in the last 7 days */
  bulkPerHour: 8,
  bulkDays: 7,
  /** Missed pickups (expired), with at least half of all finished pickups missed, in the last 90 days */
  noShowMin: 3,
  noShowRate: 0.5,
  /** Reports from other users, in the last 90 days */
  reportsMin: 3,
  windowDays: 90,
};

export type FlagCode = "BULK_RESERVING" | "NO_SHOWS" | "REPORTED";
export interface Flag {
  code: FlagCode;
  text: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Reports filed by other people about the user or their food (one row per report and user). */
function reportsAgainstSql(since: boolean) {
  const when = since ? "AND r.created_at >= :since" : "";
  // Food reports count against the post's owner; user and review reports
  // against reported_user_id. Dismissed reports don't count.
  return `
    SELECT r.report_id, fp.owner_id AS user_id FROM reports r
      JOIN food_posts fp ON fp.food_post_id = r.food_post_id
      WHERE r.target_type = 'FOOD' AND r.status <> 'DISMISSED' AND r.reporter_id <> fp.owner_id ${when}
    UNION
    SELECT r.report_id, r.reported_user_id FROM reports r
      WHERE r.target_type IN ('USER', 'REVIEW') AND r.status <> 'DISMISSED' AND r.reported_user_id IS NOT NULL ${when}`;
}

/** Flags for the given users, or for everyone when userIds is omitted. */
export async function computeFlags(userIds?: number[]): Promise<Map<number, Flag[]>> {
  const flags = new Map<number, Flag[]>();
  if (userIds && userIds.length === 0) return flags;
  const add = (userId: number, flag: Flag) => flags.set(userId, [...(flags.get(userId) ?? []), flag]);

  const onlyReceivers = userIds ? "AND receiver_id IN (:ids)" : "";
  const onlyUsers = userIds ? "WHERE t.user_id IN (:ids)" : "";
  const replacements = {
    ids: userIds ?? [],
    bulkSince: utcForSql(new Date(Date.now() - FLAG_RULES.bulkDays * DAY_MS)),
    since: utcForSql(new Date(Date.now() - FLAG_RULES.windowDays * DAY_MS)),
  };

  const [bulk, noShows, reports] = await Promise.all([
    sequelize.query<{ user_id: number; peak: number }>(
      `SELECT receiver_id AS user_id, MAX(n) AS peak FROM (
         SELECT receiver_id, DATE_FORMAT(created_at, '%Y-%m-%d %H') AS hour, COUNT(*) AS n
         FROM reservations WHERE created_at >= :bulkSince ${onlyReceivers}
         GROUP BY receiver_id, hour
       ) h GROUP BY receiver_id HAVING peak >= ${FLAG_RULES.bulkPerHour}`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query<{ user_id: number; missed: number; done: number }>(
      `SELECT receiver_id AS user_id,
              SUM(status = 'EXPIRED') AS missed, SUM(status = 'COMPLETED') AS done
       FROM reservations WHERE created_at >= :since ${onlyReceivers}
       GROUP BY receiver_id
       HAVING missed >= ${FLAG_RULES.noShowMin} AND missed >= (missed + done) * ${FLAG_RULES.noShowRate}`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query<{ user_id: number; n: number }>(
      `SELECT t.user_id, COUNT(DISTINCT t.report_id) AS n FROM (${reportsAgainstSql(true)}) t
       ${onlyUsers} GROUP BY t.user_id HAVING n >= ${FLAG_RULES.reportsMin}`,
      { replacements, type: QueryTypes.SELECT },
    ),
  ]);

  for (const row of bulk) {
    add(Number(row.user_id), {
      code: "BULK_RESERVING",
      text: `${row.peak} reservations within one hour in the last ${FLAG_RULES.bulkDays} days`,
    });
  }
  for (const row of noShows) {
    const missed = Number(row.missed);
    const finished = missed + Number(row.done);
    add(Number(row.user_id), {
      code: "NO_SHOWS",
      text: `${missed} of ${finished} pickups missed in the last ${FLAG_RULES.windowDays} days`,
    });
  }
  for (const row of reports) {
    add(Number(row.user_id), {
      code: "REPORTED",
      text: `${row.n} reports from other users in the last ${FLAG_RULES.windowDays} days`,
    });
  }
  return flags;
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

/** "ar•••@example.com": enough to recognise, not enough to contact. */
export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 2)}•••@${domain ?? ""}`;
}

/** "+91 98•••" */
export function maskPhone(phone: string | null) {
  return phone ? `${phone.slice(0, Math.min(6, phone.length - 2))}•••` : null;
}

// Per-user counts, as columns of the users query (User is the table alias).
const COUNTS = {
  posts: "(SELECT COUNT(*) FROM food_posts fp WHERE fp.owner_id = User.user_id)",
  pickups: "(SELECT COUNT(*) FROM reservations rv WHERE rv.receiver_id = User.user_id AND rv.status = 'COMPLETED')",
  no_shows: "(SELECT COUNT(*) FROM reservations rv WHERE rv.receiver_id = User.user_id AND rv.status = 'EXPIRED')",
  reports: `(SELECT COUNT(DISTINCT t.report_id) FROM (${reportsAgainstSql(false)}) t WHERE t.user_id = User.user_id)`,
};

export interface UserListQuery {
  q: string | null;
  filter: UserFilter;
  sort: UserSort;
  page: number;
  limit: number;
}

function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Deleted accounts are anonymised, so they're left out of user management. */
function searchWhere(q: string | null): WhereOptions[] {
  const where: WhereOptions[] = [{ status: { [Op.ne]: "DELETED" } }];
  if (!q) return where;
  const id = /^#?(\d+)$/.exec(q);
  const pattern = `%${escapeLike(q)}%`;
  where.push({
    [Op.or]: [
      ...(id ? [{ user_id: Number(id[1]) }] : []),
      { display_name: { [Op.like]: pattern } },
      { full_name: { [Op.like]: pattern } },
      { email: { [Op.like]: pattern } },
      { phone: { [Op.like]: pattern } },
    ],
  });
  return where;
}

function filterWhere(filter: UserFilter, flaggedIds: number[]): WhereOptions | null {
  switch (filter) {
    case "active":
      return { status: "ACTIVE" };
    case "suspended":
      return { status: "SUSPENDED" };
    case "flagged":
      // Flags matter for accounts that can still act.
      return { status: "ACTIVE", user_id: flaggedIds.length ? flaggedIds : [0] };
    default:
      return null;
  }
}

async function findUsers(query: UserListQuery, flagged: Map<number, Flag[]>, paged: boolean) {
  const search = searchWhere(query.q);
  const statusWhere = filterWhere(query.filter, [...flagged.keys()]);
  const order: Order = {
    newest: [["created_at", "DESC"]],
    reports: [[literal(COUNTS.reports), "DESC"], ["created_at", "DESC"]],
    no_shows: [[literal(COUNTS.no_shows), "DESC"], ["created_at", "DESC"]],
  }[query.sort] as Order;

  return User.findAndCountAll({
    where: { [Op.and]: statusWhere ? [...search, statusWhere] : search },
    attributes: [
      "user_id",
      "display_name",
      "email",
      "phone",
      "avatar_url",
      "role",
      "status",
      "created_at",
      ...Object.entries(COUNTS).map(([name, sql]) => [literal(sql), name] as [ReturnType<typeof literal>, string]),
    ],
    order: [...(order as unknown[]), ["user_id", "DESC"]] as Order,
    ...(paged ? { limit: query.limit, offset: (query.page - 1) * query.limit } : { limit: 10_000 }),
  });
}

type CountedUser = User & { posts: number; pickups: number; no_shows: number; reports: number };

function counted(user: User) {
  const plain = user.get({ plain: true }) as CountedUser;
  return {
    posts: Number(plain.posts),
    pickups: Number(plain.pickups),
    no_shows: Number(plain.no_shows),
    reports: Number(plain.reports),
  };
}

/** GET /api/admin/users */
export async function listUsers(query: UserListQuery) {
  const flagged = await computeFlags();
  const search = searchWhere(query.q);
  const flaggedIds = [...flagged.keys()];

  const [{ count, rows }, all, active, suspended, flaggedCount] = await Promise.all([
    findUsers(query, flagged, true),
    User.count({ where: { [Op.and]: search } }),
    User.count({ where: { [Op.and]: [...search, filterWhere("active", flaggedIds)!] } }),
    User.count({ where: { [Op.and]: [...search, filterWhere("suspended", flaggedIds)!] } }),
    User.count({ where: { [Op.and]: [...search, filterWhere("flagged", flaggedIds)!] } }),
  ]);

  const suspendedIds = rows.filter((user) => user.status === "SUSPENDED").map((user) => user.user_id);
  const suspensions = suspendedIds.length
    ? await UserSuspension.findAll({ where: { user_id: suspendedIds, lifted_at: null }, attributes: ["user_id", "until"] })
    : [];
  const untilByUser = new Map(suspensions.map((s) => [s.user_id, s.until]));

  return {
    items: rows.map((user) => ({
      user_id: user.user_id,
      display_name: user.display_name,
      email: maskEmail(user.email),
      phone: maskPhone(user.phone),
      avatar_url: user.avatar_url,
      role: user.role,
      status: user.status,
      created_at: user.created_at,
      ...counted(user),
      // Only for accounts that can still act, as in the Flagged filter.
      flags: user.status === "ACTIVE" ? (flagged.get(user.user_id) ?? []) : [],
      suspended_until: user.status === "SUSPENDED" ? (untilByUser.get(user.user_id) ?? null) : null,
    })),
    counts: { all, active, suspended, flagged: flaggedCount },
    page: query.page,
    limit: query.limit,
    total: count,
    total_pages: Math.max(1, Math.ceil(count / query.limit)),
  };
}

/** GET /api/admin/users/export: the same filters, every match (up to 10,000), full contact details. */
export async function exportUsersCsv(adminId: number, query: UserListQuery, ip: string | null) {
  const flagged = await computeFlags();
  const { rows } = await findUsers(query, flagged, false);

  await AuditLog.create({
    actor_user_id: adminId,
    action: "USERS_EXPORTED",
    entity_type: "user",
    entity_id: null,
    details: { q: query.q, filter: query.filter, sort: query.sort, rows: rows.length },
    ip_address: ip,
  });

  const header = ["ID", "Name", "Email", "Phone", "Role", "Status", "Joined", "Posts", "Pickups", "No-shows", "Reports", "Flags"];
  const lines = rows.map((user) => {
    const c = counted(user);
    return [
      user.user_id,
      user.display_name,
      user.email,
      user.phone,
      user.role,
      user.status,
      user.created_at.toISOString().slice(0, 10),
      c.posts,
      c.pickups,
      c.no_shows,
      c.reports,
      (user.status === "ACTIVE" ? (flagged.get(user.user_id) ?? []) : []).map((f) => f.code).join(" "),
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.join(","), ...lines].join("\r\n");
}

// ---------------------------------------------------------------------------
// One user
// ---------------------------------------------------------------------------

const HISTORY_ACTIONS = ["USER_SUSPENDED", "USER_REACTIVATED", "USER_SUSPENSION_ENDED", "USER_WARNED", "ADMIN_VIEWED_CONTACT"];

/** GET /api/admin/users/:id */
export async function getUserDetail(userId: number) {
  const user = await User.findByPk(userId);
  if (!user || user.status === "DELETED") throw new AppError(404, "User not found", "NOT_FOUND");

  const [counts, openPosts, activeReservations, lastLogin, rating, flags, suspension, history] = await Promise.all([
    User.findByPk(userId, {
      attributes: Object.entries(COUNTS).map(([name, sql]) => [literal(sql), name] as [ReturnType<typeof literal>, string]),
    }),
    FoodPost.count({ where: { owner_id: userId, status: ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"] } }),
    Reservation.count({ where: { receiver_id: userId, status: "ACTIVE" } }),
    RefreshToken.max<Date, RefreshToken>("created_at", { where: { user_id: userId } }),
    Review.findOne({
      // Both sides; hidden reviews don't count.
      where: { reviewee_id: userId, hidden_at: null },
      attributes: [
        [fn("AVG", col("rating")), "average"],
        [fn("COUNT", col("review_id")), "count"],
      ],
      raw: true,
    }) as unknown as Promise<{ average: string | number | null; count: string | number } | null>,
    computeFlags([userId]),
    UserSuspension.findOne({
      where: { user_id: userId, lifted_at: null },
      order: [["user_suspension_id", "DESC"]],
      include: [{ model: User, as: "suspender", attributes: ["display_name"] }],
    }),
    AuditLog.findAll({
      where: { entity_type: "user", entity_id: userId, action: HISTORY_ACTIONS },
      include: [{ model: User, as: "actor", attributes: ["display_name"] }],
      order: [["audit_log_id", "DESC"]],
      limit: 15,
    }),
  ]);

  const c = counted(counts!);
  const finished = c.pickups + c.no_shows;

  return {
    user_id: user.user_id,
    display_name: user.display_name,
    full_name: user.full_name,
    avatar_url: user.avatar_url,
    role: user.role,
    status: user.status,
    email: maskEmail(user.email),
    phone: maskPhone(user.phone),
    email_verified: user.email_verified_at !== null,
    phone_verified: user.phone_verified_at !== null,
    created_at: user.created_at,
    last_login_at: lastLogin ?? null,
    stats: {
      ...c,
      open_posts: openPosts,
      active_reservations: activeReservations,
      // Collected ÷ (collected + missed); null before any pickup has finished.
      reliability: finished > 0 ? Math.round((c.pickups / finished) * 100) : null,
      rating: rating?.average != null ? Math.round(Number(rating.average) * 10) / 10 : null,
      review_count: Number(rating?.count ?? 0),
    },
    flags: user.status === "ACTIVE" ? (flags.get(userId) ?? []) : [],
    suspension:
      user.status === "SUSPENDED"
        ? {
            reason: suspension?.reason ?? null,
            until: suspension?.until ?? null,
            note: suspension?.note ?? null,
            since: suspension?.created_at ?? null,
            by: suspension?.suspender?.display_name ?? null,
          }
        : null,
    history: history.map((row) => ({
      action: row.action,
      at: row.created_at,
      by: row.actor?.display_name ?? null,
      details: row.details,
    })),
    // What the screen can offer: admins can't be suspended or warned.
    can_moderate: user.role !== "ADMIN",
  };
}

/** GET /api/admin/users/:id/contact: full email and phone. Every view is audit-logged. */
export async function getUserContact(adminId: number, userId: number, ip: string | null) {
  const user = await User.findByPk(userId, { attributes: ["user_id", "email", "phone", "status"] });
  if (!user || user.status === "DELETED") throw new AppError(404, "User not found", "NOT_FOUND");

  await AuditLog.create({
    actor_user_id: adminId,
    action: "ADMIN_VIEWED_CONTACT",
    entity_type: "user",
    entity_id: userId,
    ip_address: ip,
  });
  return { email: user.email, phone: user.phone };
}
