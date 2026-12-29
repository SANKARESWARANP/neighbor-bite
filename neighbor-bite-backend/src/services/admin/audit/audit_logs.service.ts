// The audit log viewer (wireframe A10). Read-only: entries are written by the
// services that do the actions.

import { Op, type WhereOptions } from "sequelize";
import { AuditLog, FoodPost, User } from "../../../models";
import { csvCell } from "../../public/me/stats.service";

/** The "Area" filter: which actions belong together. */
const AREAS = {
  sign_in: ["USER_SIGNED_IN", "LOGIN_LOCKED", "PASSWORD_CHANGED"],
  users: [
    "USER_SUSPENDED",
    "USER_REACTIVATED",
    "USER_SUSPENSION_ENDED",
    "USER_WARNED",
    "ADMIN_VIEWED_CONTACT",
    "USERS_EXPORTED",
    "ACCOUNT_DEACTIVATED",
    "ACCOUNT_REACTIVATED",
    "ACCOUNT_DELETED",
  ],
  food: [
    "FOOD_POST_UPDATED",
    "FOOD_POST_CANCELLED",
    "FOOD_POST_EXPIRED",
    "FOOD_POST_HIDDEN",
    "FOOD_POST_UNHIDDEN",
    "FOOD_POST_REMOVED",
  ],
  reservations: [
    "RESERVATION_CREATED",
    "RESERVATION_CANCELLED",
    "RESERVATION_COMPLETED",
    "RESERVATION_EXPIRED",
    "RESERVATIONS_EXPORTED",
  ],
  reports: ["REPORT_UPDATED", "REPORT_RESOLVED"],
  categories: ["CATEGORY_CREATED", "CATEGORY_UPDATED", "CATEGORY_DELETED", "CATEGORIES_REORDERED"],
  system: ["SETTINGS_UPDATED", "AUDIT_LOG_EXPORTED"],
};
export type AuditArea = keyof typeof AREAS;
export const AUDIT_AREAS = Object.keys(AREAS) as AuditArea[];
export const AUDIT_ACTORS = ["admins", "users", "system"] as const;
export type AuditActor = (typeof AUDIT_ACTORS)[number];

export interface AuditQuery {
  q: string | null;
  area: AuditArea | null;
  actor: AuditActor | null;
  /** Only the last N days */
  days: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPORT_MAX = 10_000;

/** The codes shown in the app: RSV-000012, RPT-0003, FD-12 and USR-7. */
const CODES: Record<string, string> = { RSV: "reservation", RPT: "report", FD: "food_post", USR: "user" };

function searchWhere(q: string): WhereOptions {
  const code = /^([a-z]+)-0*(\d{1,10})$/i.exec(q);
  const type = code && CODES[code[1].toUpperCase()];
  if (type) {
    const id = Number(code[2]);
    const about = { entity_type: type, entity_id: id };
    return type === "user" ? { [Op.or]: [about, { actor_user_id: id }] } : about;
  }
  const number = /^#?(\d{1,10})$/.exec(q);
  if (number) return { [Op.or]: [{ entity_id: Number(number[1]) }, { actor_user_id: Number(number[1]) }] };

  const pattern = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  return { [Op.or]: [{ "$actor.display_name$": { [Op.like]: pattern } }, { "$actor.email$": { [Op.like]: pattern } }] };
}

function findLogs(query: AuditQuery, limit: number, before?: number) {
  const where: WhereOptions[] = [];
  if (query.area) where.push({ action: AREAS[query.area] });
  if (query.actor === "system") where.push({ actor_user_id: null });
  else if (query.actor) where.push({ "$actor.role$": query.actor === "admins" ? "ADMIN" : "USER" });
  if (query.days) where.push({ created_at: { [Op.gte]: new Date(Date.now() - query.days * DAY_MS) } });
  if (query.q) where.push(searchWhere(query.q));
  if (before) where.push({ audit_log_id: { [Op.lt]: before } });

  return AuditLog.findAll({
    where: { [Op.and]: where },
    include: [{ model: User, as: "actor", attributes: ["user_id", "display_name", "avatar_url", "role"] }],
    order: [["audit_log_id", "DESC"]],
    limit,
  });
}

/** The names of the users and food posts the entries are about. */
async function namesOf(rows: AuditLog[]) {
  const ids = (type: string) => [
    ...new Set(rows.filter((r) => r.entity_type === type && r.entity_id !== null).map((r) => r.entity_id!)),
  ];
  const [users, posts] = await Promise.all([
    User.findAll({ where: { user_id: ids("user") }, attributes: ["user_id", "display_name"] }),
    FoodPost.findAll({ where: { food_post_id: ids("food_post") }, attributes: ["food_post_id", "title"] }),
  ]);
  return new Map<string, string>([
    ...users.map((user) => [`user:${user.user_id}`, user.display_name] as const),
    ...posts.map((post) => [`food_post:${post.food_post_id}`, post.title] as const),
  ]);
}

/** The details without the hash that identifies a browser; it means nothing to a reader. */
function readable(details: AuditLog["details"]) {
  if (!details) return null;
  const { device: _device, ...rest } = details;
  return Object.keys(rest).length > 0 ? rest : null;
}

/** "49.37.x.x". The export has the full address. */
function maskIp(ip: string | null) {
  if (!ip) return null;
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.\d+\.\d+$/i.exec(ip);
  if (v4) return `${v4[1]}.${v4[2]}.x.x`;
  if (ip === "::1") return ip;
  return `${ip.split(":").slice(0, 2).join(":")}:…`;
}

/** GET /api/admin/audit-logs. Newest first; `before` is the last entry already shown. */
export async function listAuditLogs(query: AuditQuery, limit: number, before?: number) {
  const found = await findLogs(query, limit + 1, before);
  const rows = found.slice(0, limit);
  const names = await namesOf(rows);
  return {
    items: rows.map((row) => ({
      audit_log_id: row.audit_log_id,
      at: row.created_at,
      action: row.action,
      actor: row.actor
        ? {
            user_id: row.actor.user_id,
            display_name: row.actor.display_name,
            avatar_url: row.actor.avatar_url,
            role: row.actor.role,
          }
        : null,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      entity_name: names.get(`${row.entity_type}:${row.entity_id}`) ?? null,
      ip: maskIp(row.ip_address),
      details: readable(row.details),
    })),
    has_more: found.length > limit,
  };
}

/** GET /api/admin/audit-logs/export: the same filters, the newest 10,000, with full IP addresses. */
export async function exportAuditCsv(adminId: number, query: AuditQuery, ip: string | null) {
  const rows = await findLogs(query, EXPORT_MAX);
  await AuditLog.create({
    actor_user_id: adminId,
    action: "AUDIT_LOG_EXPORTED",
    entity_type: null,
    entity_id: null,
    details: { ...query, rows: rows.length },
    ip_address: ip,
  });

  const header = ["ID", "Time (UTC)", "Actor", "Actor ID", "Role", "Action", "About", "About ID", "IP", "Details"];
  const lines = rows.map((row) => {
    const details = readable(row.details);
    return [
      row.audit_log_id,
      row.created_at.toISOString(),
      row.actor?.display_name,
      row.actor_user_id,
      row.actor?.role,
      row.action,
      row.entity_type,
      row.entity_id,
      row.ip_address,
      details && JSON.stringify(details),
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.join(","), ...lines].join("\r\n");
}
