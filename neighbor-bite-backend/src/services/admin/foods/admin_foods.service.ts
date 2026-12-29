// Food post management for admins (wireframe A04).
//
// Hide: soft and reversible. The post leaves the feed and map and can't be
// reserved; reservations already made carry on.
// Remove: the emergency action (spec §12). The post is cancelled like a
// provider cancellation (reservations → CANCELLED_BY_POST), marked REMOVED for
// good, and people who already collected food from it can get a safety alert.

import { literal, Op, QueryTypes } from "sequelize";
import type { Order, WhereOptions } from "sequelize";
import { sendMail } from "../../../config/mail.config";
import { AppError } from "../../../middleware/error_handler";
import {
  Address,
  Allergen,
  AuditLog,
  FoodCategory,
  FoodImage,
  FoodPost,
  Notification,
  Reservation,
  sequelize,
  User,
} from "../../../models";
import type { FoodPostStatus, SuspensionReason } from "../../../models";
import { escapeHtml } from "../../../utils/html";
import { expireOverduePosts } from "../../public/expiry/expiry.service";
import { notify, type Notice } from "../../public/notifications/notify.service";
import { suspendUser } from "../users/suspension.service";

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];
const ALL_STATUSES: FoodPostStatus[] = [...OPEN_STATUSES, "COMPLETED", "CANCELLED", "EXPIRED"];

export const POST_FILTERS = ["all", ...ALL_STATUSES, "flagged", "hidden", "removed"] as const;
export type PostFilter = (typeof POST_FILTERS)[number];

export const REMOVE_REASONS = ["UNSAFE_ILLNESS", "ALLERGEN_MISREPRESENTED", "FRAUDULENT", "POLICY_VIOLATION"] as const;
export type RemoveReason = (typeof REMOVE_REASONS)[number];

const REMOVE_TEXT: Record<RemoveReason, string> = {
  UNSAFE_ILLNESS: "Unsafe food: illness reported",
  ALLERGEN_MISREPRESENTED: "Allergens were not declared correctly",
  FRAUDULENT: "Fraudulent listing",
  POLICY_VIOLATION: "A breach of the community rules",
};

// The provider's suspension reason when "suspend the provider" is ticked.
const SUSPEND_REASON: Record<RemoveReason, SuspensionReason> = {
  UNSAFE_ILLNESS: "UNSAFE_FOOD",
  ALLERGEN_MISREPRESENTED: "UNSAFE_FOOD",
  FRAUDULENT: "FRAUD_SPAM",
  POLICY_VIOLATION: "OTHER",
};

// ---------------------------------------------------------------------------
// SQL pieces, on the FoodPost table alias
// ---------------------------------------------------------------------------

/** Reports about the food in this post (not about people). Dismissed ones don't count. */
const REPORTS_SQL = (extra = "") => `(SELECT COUNT(*) FROM reports r
  WHERE r.food_post_id = FoodPost.food_post_id AND r.target_type = 'FOOD' AND r.status <> 'DISMISSED' ${extra})`;
// Report statuses: OPEN, UNDER_REVIEW, RESOLVED, DISMISSED. Unsafe-food and illness reports are URGENT.
const OPEN_REPORT = "AND r.status IN ('OPEN', 'UNDER_REVIEW')";
const URGENT_REPORT = `${OPEN_REPORT} AND r.priority = 'URGENT'`;

/** The deadline goes past the category's shelf-life limit (e.g. after an admin lowered it). */
const OVER_LIMIT_SQL = `EXISTS (SELECT 1 FROM food_categories fc
  WHERE fc.food_category_id = FoodPost.category_id AND fc.max_shelf_life_hours IS NOT NULL
  AND (FoodPost.prepared_at IS NULL
       OR TIMESTAMPDIFF(MINUTE, FoodPost.prepared_at, FoodPost.available_until) > fc.max_shelf_life_hours * 60))`;

export const FLAG_REPORTS_MIN = 2;

/** Flags only matter while a post is live and not already moderated. */
const FLAGGED_WHERE: WhereOptions = {
  [Op.and]: [
    { status: OPEN_STATUSES, moderation: null },
    {
      [Op.or]: [
        literal(OVER_LIMIT_SQL),
        literal(`${REPORTS_SQL()} >= ${FLAG_REPORTS_MIN}`),
        literal(`${REPORTS_SQL(URGENT_REPORT)} > 0`),
      ],
    },
  ],
};

function filterWhere(filter: PostFilter): WhereOptions | null {
  switch (filter) {
    case "all":
      return null;
    case "flagged":
      return FLAGGED_WHERE;
    case "hidden":
      return { moderation: "HIDDEN" };
    case "removed":
      return { moderation: "REMOVED" };
    default:
      return { status: filter };
  }
}

function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Title, provider name, or #id. */
function searchWhere(q: string | null): WhereOptions | null {
  if (!q) return null;
  const id = /^#?(\d+)$/.exec(q);
  const pattern = `%${escapeLike(q)}%`;
  return {
    [Op.or]: [
      ...(id ? [{ food_post_id: Number(id[1]) }] : []),
      { title: { [Op.like]: pattern } },
      { "$owner.display_name$": { [Op.like]: pattern } },
    ],
  };
}

type FlagRow = { status: FoodPostStatus; moderation: string | null; over_limit: unknown; reports: unknown; urgent_reports: unknown };

function flagsOf(row: FlagRow, maxHours: number | null) {
  const flags: { code: "OVER_LIMIT" | "REPORTED" | "URGENT_REPORT"; text: string }[] = [];
  if (!OPEN_STATUSES.includes(row.status) || row.moderation) return flags;
  if (Number(row.over_limit)) {
    flags.push({ code: "OVER_LIMIT", text: maxHours ? `Deadline is past the ${maxHours} h category limit` : "Deadline is past the category limit" });
  }
  const urgent = Number(row.urgent_reports);
  if (urgent > 0) flags.push({ code: "URGENT_REPORT", text: urgent === 1 ? "1 urgent report" : `${urgent} urgent reports` });
  if (Number(row.reports) >= FLAG_REPORTS_MIN) flags.push({ code: "REPORTED", text: `${row.reports} reports` });
  return flags;
}

export interface PostListQuery {
  q: string | null;
  filter: PostFilter;
  page: number;
  limit: number;
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

/** GET /api/admin/foods */
export async function listAdminFoods(query: PostListQuery) {
  // Overdue posts become EXPIRED first, so the status filters are right.
  await expireOverduePosts();

  const search = searchWhere(query.q);
  const status = filterWhere(query.filter);
  const where = { [Op.and]: [search, status].filter(Boolean) as WhereOptions[] };
  const ownerInclude = { model: User, as: "owner", attributes: ["user_id", "display_name", "status"], required: true };

  const [{ count, rows }, statusCounts, flagged, hidden, removed] = await Promise.all([
    FoodPost.findAndCountAll({
      where,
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
        [literal(REPORTS_SQL()), "reports"],
        [literal(REPORTS_SQL(OPEN_REPORT)), "open_reports"],
        [literal(REPORTS_SQL(URGENT_REPORT)), "urgent_reports"],
        [literal(OVER_LIMIT_SQL), "over_limit"],
      ],
      include: [
        ownerInclude,
        { model: FoodCategory, as: "category", attributes: ["food_category_id", "name", "max_shelf_life_hours"] },
        { model: Address, as: "pickup_address", attributes: ["city"] },
      ],
      order: [["created_at", "DESC"], ["food_post_id", "DESC"]] as Order,
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
      distinct: true,
      subQuery: false,
    }),
    // Counts for the filter chips, within the search.
    FoodPost.findAll({
      where: search ?? {},
      attributes: ["status", [literal("COUNT(*)"), "n"]],
      include: [{ ...ownerInclude, attributes: [] }],
      group: ["status"],
      raw: true,
    }) as unknown as Promise<{ status: FoodPostStatus; n: number | string }[]>,
    FoodPost.count({ where: { [Op.and]: [search ?? {}, FLAGGED_WHERE] }, include: [{ ...ownerInclude, attributes: [] }] }),
    FoodPost.count({ where: { [Op.and]: [search ?? {}, { moderation: "HIDDEN" }] }, include: [{ ...ownerInclude, attributes: [] }] }),
    FoodPost.count({ where: { [Op.and]: [search ?? {}, { moderation: "REMOVED" }] }, include: [{ ...ownerInclude, attributes: [] }] }),
  ]);

  const byStatus = Object.fromEntries(ALL_STATUSES.map((s) => [s, 0])) as Record<FoodPostStatus, number>;
  for (const row of statusCounts) byStatus[row.status] = Number(row.n);

  return {
    items: rows.map((post) => {
      const plain = post.get({ plain: true }) as FoodPost & {
        reports: unknown;
        open_reports: unknown;
        urgent_reports: unknown;
        over_limit: unknown;
      };
      return {
        food_post_id: plain.food_post_id,
        title: plain.title,
        is_vegetarian: plain.is_vegetarian,
        status: plain.status,
        moderation: plain.moderation,
        category: plain.category ? { food_category_id: plain.category.food_category_id, name: plain.category.name } : null,
        city: plain.pickup_address?.city ?? null,
        provider: { user_id: plain.owner!.user_id, display_name: plain.owner!.display_name, status: plain.owner!.status },
        quantities: {
          total: plain.total_quantity,
          available: plain.available_quantity,
          reserved: plain.reserved_quantity,
          collected: plain.collected_quantity,
        },
        quantity_unit: plain.quantity_unit,
        available_until: plain.available_until,
        created_at: plain.created_at,
        reports: { total: Number(plain.reports), open: Number(plain.open_reports), urgent: Number(plain.urgent_reports) },
        flags: flagsOf(plain, plain.category?.max_shelf_life_hours ?? null),
      };
    }),
    counts: {
      all: Object.values(byStatus).reduce((sum, n) => sum + n, 0),
      ...byStatus,
      flagged,
      hidden,
      removed,
    },
    page: query.page,
    limit: query.limit,
    total: count,
    total_pages: Math.max(1, Math.ceil(count / query.limit)),
  };
}

// ---------------------------------------------------------------------------
// One post
// ---------------------------------------------------------------------------

const HISTORY_ACTIONS = [
  "FOOD_POST_UPDATED",
  "FOOD_POST_CANCELLED",
  "FOOD_POST_EXPIRED",
  "FOOD_POST_HIDDEN",
  "FOOD_POST_UNHIDDEN",
  "FOOD_POST_REMOVED",
];

/** GET /api/admin/foods/:id */
export async function getAdminFood(id: number) {
  await expireOverduePosts({ food_post_id: id });

  const post = await FoodPost.findByPk(id, {
    attributes: {
      include: [
        [literal(OVER_LIMIT_SQL), "over_limit"],
        [literal(REPORTS_SQL()), "reports"],
        [literal(REPORTS_SQL(URGENT_REPORT)), "urgent_reports"],
      ],
    },
    include: [
      { model: User, as: "owner", attributes: ["user_id", "display_name", "status", "role"] },
      { model: FoodCategory, as: "category", attributes: ["food_category_id", "name", "max_shelf_life_hours"] },
      { model: Address, as: "pickup_address", attributes: ["label", "address_line", "city"] },
      { model: FoodImage, as: "images", attributes: ["image_url", "sort_order"] },
      { model: Allergen, as: "allergens", attributes: ["name"], through: { attributes: [] } },
    ],
    order: [[{ model: FoodImage, as: "images" }, "sort_order", "ASC"]],
  });
  if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");

  const [reservations, reports, history] = await Promise.all([
    Reservation.findAll({
      where: { food_post_id: id },
      attributes: ["reservation_id", "quantity", "status", "created_at", "verified_at"],
      include: [{ model: User, as: "receiver", attributes: ["user_id", "display_name"] }],
      order: [["created_at", "DESC"]],
    }),
    sequelize.query<{ report_id: number; category: string; priority: string; status: string; illness: number; created_at: Date; reporter: string }>(
      `SELECT r.report_id, r.category, r.priority, r.status, r.illness, r.created_at, u.display_name AS reporter
       FROM reports r
       JOIN users u ON u.user_id = r.reporter_id
       WHERE r.food_post_id = :id AND r.target_type = 'FOOD'
       ORDER BY r.created_at DESC LIMIT 20`,
      { replacements: { id }, type: QueryTypes.SELECT },
    ),
    AuditLog.findAll({
      where: { entity_type: "food_post", entity_id: id, action: HISTORY_ACTIONS },
      include: [{ model: User, as: "actor", attributes: ["display_name"] }],
      order: [["audit_log_id", "DESC"]],
      limit: 15,
    }),
  ]);

  const plain = post.get({ plain: true }) as FoodPost & { over_limit: unknown; reports: unknown; urgent_reports: unknown };
  const open = OPEN_STATUSES.includes(post.status);
  const counts = (status: string) => reservations.filter((r) => r.status === status).length;

  return {
    food_post_id: post.food_post_id,
    title: post.title,
    description: post.description,
    ingredients: post.ingredients,
    is_vegetarian: post.is_vegetarian,
    status: post.status,
    moderation: post.moderation,
    moderation_reason: post.moderation_reason,
    moderated_at: post.moderated_at,
    category: post.category ? { name: post.category.name, max_shelf_life_hours: post.category.max_shelf_life_hours } : null,
    allergens: (post.allergens ?? []).map((a) => a.name),
    images: (post.images ?? []).map((image) => image.image_url),
    provider: {
      user_id: post.owner!.user_id,
      display_name: post.owner!.display_name,
      status: post.owner!.status,
      is_admin: post.owner!.role === "ADMIN",
    },
    // Admins see the exact pickup address.
    pickup: post.pickup_address
      ? { label: post.pickup_address.label, address_line: post.pickup_address.address_line, city: post.pickup_address.city }
      : null,
    quantities: {
      total: post.total_quantity,
      available: post.available_quantity,
      reserved: post.reserved_quantity,
      collected: post.collected_quantity,
    },
    quantity_unit: post.quantity_unit,
    prepared_at: post.prepared_at,
    available_until: post.available_until,
    created_at: post.created_at,
    flags: flagsOf(plain, post.category?.max_shelf_life_hours ?? null),
    reservations: reservations.map((r) => ({
      reservation_id: r.reservation_id,
      receiver: r.receiver ? { user_id: r.receiver.user_id, display_name: r.receiver.display_name } : null,
      quantity: r.quantity,
      status: r.status,
      created_at: r.created_at,
      verified_at: r.verified_at,
    })),
    reports,
    history: history.map((row) => ({ action: row.action, at: row.created_at, by: row.actor?.display_name ?? null, details: row.details })),
    // What the screen can offer.
    can_hide: open && post.moderation === null,
    can_unhide: post.moderation === "HIDDEN",
    can_remove: post.moderation !== "REMOVED",
    // For the removal dialog.
    impact: {
      active_reservations: counts("ACTIVE"),
      collected_by: new Set(reservations.filter((r) => r.status === "COMPLETED").map((r) => r.receiver?.user_id)).size,
      is_open: open,
    },
  };
}

// ---------------------------------------------------------------------------
// Hide and unhide
// ---------------------------------------------------------------------------

/** POST /api/admin/foods/:id/hide { reason } */
export async function hideFood(adminId: number, id: number, reason: string, ip: string | null) {
  await expireOverduePosts({ food_post_id: id });
  return sequelize.transaction(async (transaction) => {
    const post = await FoodPost.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
    if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");
    if (post.moderation) throw new AppError(409, `This post is already ${post.moderation.toLowerCase()}`, "ALREADY_MODERATED");
    if (!OPEN_STATUSES.includes(post.status)) {
      throw new AppError(409, "Only a live post can be hidden; closed posts aren't shown anyway", "NOT_OPEN");
    }

    await post.update({ moderation: "HIDDEN", moderation_reason: reason, moderated_at: new Date() }, { transaction });
    await AuditLog.create(
      { actor_user_id: adminId, action: "FOOD_POST_HIDDEN", entity_type: "food_post", entity_id: id, details: { reason }, ip_address: ip },
      { transaction },
    );
    await Notification.create(
      {
        user_id: post.owner_id,
        type: "FOOD_POST_HIDDEN",
        title: "Your food post is hidden while we review it",
        message: `The NeighborBite team has hidden ${post.title} from Find food while they check it. Reservations already made still stand.`,
        related_food_post_id: id,
      },
      { transaction },
    );
    return { food_post_id: id, moderation: "HIDDEN" as const };
  });
}

/** POST /api/admin/foods/:id/unhide */
export async function unhideFood(adminId: number, id: number, ip: string | null) {
  return sequelize.transaction(async (transaction) => {
    const post = await FoodPost.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
    if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");
    if (post.moderation !== "HIDDEN") throw new AppError(409, "This post isn't hidden", "NOT_HIDDEN");

    await post.update({ moderation: null, moderation_reason: null, moderated_at: null }, { transaction });
    await AuditLog.create(
      { actor_user_id: adminId, action: "FOOD_POST_UNHIDDEN", entity_type: "food_post", entity_id: id, ip_address: ip },
      { transaction },
    );
    await Notification.create(
      {
        user_id: post.owner_id,
        type: "FOOD_POST_UNHIDDEN",
        title: "Your food post is visible again",
        message: `${post.title} is back on Find food.`,
        related_food_post_id: id,
      },
      { transaction },
    );
    return { food_post_id: id, moderation: null };
  });
}

// ---------------------------------------------------------------------------
// Emergency removal
// ---------------------------------------------------------------------------

export interface RemoveInput {
  reason: RemoveReason;
  /** Send a safety alert to people who already collected food from it */
  alert_collected: boolean;
  /** Also suspend the provider (permanently, until an admin reactivates them) */
  suspend_provider: boolean;
  note: string | null;
}

/** POST /api/admin/foods/:id/remove */
export async function removeFood(adminId: number, id: number, input: RemoveInput, ip: string | null) {
  await expireOverduePosts({ food_post_id: id });

  const result = await sequelize.transaction(async (transaction) => {
    // Post first, then its reservations: the same lock order as everywhere else.
    const post = await FoodPost.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
    if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");
    if (post.moderation === "REMOVED") throw new AppError(409, "This post has already been removed", "ALREADY_REMOVED");

    const reservations = await Reservation.findAll({
      where: { food_post_id: id, status: ["ACTIVE", "COMPLETED"] },
      attributes: ["reservation_id", "receiver_id", "quantity", "status"],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    const active = reservations.filter((r) => r.status === "ACTIVE");
    const collectors = [...new Set(reservations.filter((r) => r.status === "COMPLETED").map((r) => r.receiver_id))];
    const wasOpen = OPEN_STATUSES.includes(post.status);
    const why = REMOVE_TEXT[input.reason];

    if (active.length > 0) {
      await Reservation.update(
        // The pickup codes stop working.
        { status: "CANCELLED_BY_POST", otp_hash: null, qr_nonce_hash: null },
        { where: { reservation_id: active.map((r) => r.reservation_id) }, transaction },
      );
    }
    if (wasOpen) {
      post.status = "CANCELLED";
      post.reserved_quantity = 0;
    }
    post.moderation = "REMOVED";
    post.moderation_reason = input.note ? `${input.reason}: ${input.note}` : input.reason;
    post.moderated_at = new Date();
    await post.save({ transaction });

    const removal = {
      actor_user_id: adminId,
      action: "FOOD_POST_REMOVED",
      entity_type: "food_post",
      entity_id: id,
      details: {
        reason: input.reason,
        note: input.note,
        was_status: wasOpen ? "open" : post.status,
        cancelled_reservation_ids: active.map((r) => r.reservation_id),
        alerted_user_ids: input.alert_collected ? collectors : [],
        suspend_provider: input.suspend_provider,
      },
      ip_address: ip,
    };
    // The provider's own cancellation record too, so their post page explains it.
    // Written before the removal so the removal is the latest history entry.
    const audits: Record<string, unknown>[] = [];
    if (wasOpen) {
      audits.push({
        actor_user_id: adminId,
        action: "FOOD_POST_CANCELLED",
        entity_type: "food_post",
        entity_id: id,
        details: {
          by: "admin",
          reason: "ADMIN_REMOVED",
          message: null,
          cancelled_reservations: active.length,
          released_quantity: active.reduce((sum, r) => sum + r.quantity, 0),
          reservation_ids: active.map((r) => r.reservation_id),
        },
        ip_address: ip,
      });
    }
    audits.push(removal);
    await AuditLog.bulkCreate(audits, { transaction });

    const notices: Notice[] = [
      {
        user_id: post.owner_id,
        type: "FOOD_POST_REMOVED",
        title: "Your food post was removed",
        message: `The NeighborBite team removed ${post.title}. Reason: ${why}.${
          active.length ? ` ${active.length} reservation${active.length === 1 ? " was" : "s were"} cancelled.` : ""
        }`,
        related_food_post_id: id,
      },
      ...active.map((r) => ({
        user_id: r.receiver_id,
        type: "FOOD_POST_CANCELLED",
        title: "A food post you reserved was removed",
        message: `The NeighborBite team removed ${post.title} for safety reasons, so your reservation of ${r.quantity} ${post.quantity_unit} was cancelled. Please don't go to collect it.`,
        related_food_post_id: id,
        related_reservation_id: r.reservation_id,
      })),
      ...(input.alert_collected
        ? collectors.map((userId) => ({
            user_id: userId,
            type: "SAFETY_ALERT",
            title: "Safety alert: don't eat food from this listing",
            message: `You collected ${post.title} through NeighborBite. It has been removed: ${why}. Please don't eat any of it that's left. If you feel unwell, contact a doctor.`,
            related_food_post_id: id,
          }))
        : []),
    ];
    await notify(notices, transaction);

    return { post, active, collectors, why };
  });

  // A safety alert should reach people even if they don't open the app.
  let emailed = 0;
  if (input.alert_collected && result.collectors.length) {
    const users = await User.findAll({ where: { user_id: result.collectors, status: { [Op.ne]: "DELETED" } }, attributes: ["email", "display_name"] });
    for (const user of users) {
      try {
        await sendMail({
          to: user.email,
          subject: "Safety alert: don't eat food from a NeighborBite listing",
          html: `<div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
            <p>Hi ${escapeHtml(user.display_name)},</p>
            <p>You collected <b>${escapeHtml(result.post.title)}</b> through NeighborBite. The listing has been removed: ${escapeHtml(result.why)}.</p>
            <p><b>Please don't eat any of it that's left.</b> If you feel unwell, contact a doctor.</p>
            <p style="color: #666; font-size: 13px;">NeighborBite</p>
          </div>`,
        });
        emailed += 1;
      } catch (error) {
        console.warn("Safety alert email not sent:", error instanceof Error ? error.message : error);
      }
    }
  }

  // Suspending is its own transaction (it also cancels the provider's other posts).
  let providerSuspended = false;
  let providerNote: string | null = null;
  if (input.suspend_provider) {
    try {
      await suspendUser(
        adminId,
        result.post.owner_id,
        { reason: SUSPEND_REASON[input.reason], days: null, note: `Pending investigation of food post #${id}.${input.note ? ` ${input.note}` : ""}` },
        ip,
      );
      providerSuspended = true;
    } catch (error) {
      // Already suspended, an admin, or yourself: the removal still stands.
      providerNote = error instanceof AppError ? error.message : "The provider could not be suspended";
    }
  }

  return {
    food_post_id: id,
    status: result.post.status,
    moderation: "REMOVED" as const,
    cancelled_reservations: result.active.length,
    alerted: input.alert_collected ? result.collectors.length : 0,
    emailed,
    provider_suspended: providerSuspended,
    provider_note: providerNote,
  };
}
