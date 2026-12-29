// Report management for admins (wireframe A06).
//
// The queue is sorted by priority (urgent first), then oldest first. An admin
// can move a report to "under review", assign it to themselves, write notes,
// and close it with one action: dismiss, warn, remove the listing, suspend,
// hide the review, or resolve without action. The reporter hears that their
// report was reviewed, never what was done to the other person.

import { literal, QueryTypes } from "sequelize";
import type { Order, WhereOptions } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import {
  AuditLog,
  FoodCategory,
  FoodImage,
  FoodPost,
  Notification,
  Report,
  ReportEvent,
  ReportImage,
  Reservation,
  Review,
  sequelize,
  User,
} from "../../../models";
import type { ReportPriority, ReportStatus, SuspensionReason } from "../../../models";
import { REASON_TEXT, reportCode, type ReportReason } from "../../public/reports/reports.service";
import { ratingWhere } from "../../public/reviews/ratings";
import { removeFood, unhideFood, type RemoveReason } from "../foods/admin_foods.service";
import { suspendUser, warnUser } from "../users/suspension.service";
import { utcForSql } from "../../../utils/sql_date";

export const REPORT_TABS = ["open", "in_review", "resolved"] as const;
export type ReportTab = (typeof REPORT_TABS)[number];
const TAB_STATUSES: Record<ReportTab, ReportStatus[]> = {
  open: ["OPEN"],
  in_review: ["UNDER_REVIEW"],
  resolved: ["RESOLVED", "DISMISSED"],
};
const LIVE: ReportStatus[] = ["OPEN", "UNDER_REVIEW"];
const PRIORITY_ORDER = literal("FIELD(Report.priority, 'URGENT', 'HIGH', 'NORMAL')");

export const REPORT_ACTIONS = ["DISMISS", "WARN", "REMOVE_LISTING", "SUSPEND", "HIDE_REVIEW", "RESOLVE"] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

/** What's stored in reports.resolution for each action. */
const RESOLUTION: Record<ReportAction, string> = {
  DISMISS: "DISMISSED",
  WARN: "WARNED",
  REMOVE_LISTING: "LISTING_REMOVED",
  SUSPEND: "SUSPENDED",
  HIDE_REVIEW: "REVIEW_HIDDEN",
  RESOLVE: "NO_ACTION",
};

const reasonText = (code: string) => REASON_TEXT[code as ReportReason] ?? code;

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

export interface ReportListQuery {
  tab: ReportTab;
  priority: ReportPriority | null;
  food_post_id: number | null;
  page: number;
  limit: number;
}

/** GET /api/admin/reports */
export async function listAdminReports(query: ReportListQuery) {
  const scope: WhereOptions = query.food_post_id ? { food_post_id: query.food_post_id } : {};
  const where: WhereOptions = {
    ...scope,
    status: TAB_STATUSES[query.tab],
    ...(query.priority ? { priority: query.priority } : {}),
  };
  const order: Order =
    query.tab === "resolved" ? [["resolved_at", "DESC"], ["report_id", "DESC"]] : [[PRIORITY_ORDER, "ASC"], ["created_at", "ASC"], ["report_id", "ASC"]];

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [{ count, rows }, byStatus, urgent, resolution] = await Promise.all([
    Report.findAndCountAll({
      where,
      include: [
        { model: User, as: "reporter", attributes: ["user_id", "display_name"] },
        { model: User, as: "reported_user", attributes: ["user_id", "display_name", "status"] },
        { model: User, as: "assigned_admin", attributes: ["user_id", "display_name"] },
        { model: FoodPost, as: "food_post", attributes: ["food_post_id", "title"] },
      ],
      order,
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
      distinct: true,
    }),
    Report.findAll({
      where: scope,
      attributes: ["status", [literal("COUNT(*)"), "n"]],
      group: ["status"],
      raw: true,
    }) as unknown as Promise<{ status: ReportStatus; n: number | string }[]>,
    Report.count({ where: { ...scope, status: LIVE, priority: "URGENT" } }),
    // Average time to close, over the last 30 days.
    sequelize.query<{ minutes: string | number | null }>(
      `SELECT AVG(TIMESTAMPDIFF(MINUTE, created_at, resolved_at)) AS minutes FROM reports
       WHERE resolved_at IS NOT NULL AND resolved_at >= :since`,
      { replacements: { since: utcForSql(since) }, type: QueryTypes.SELECT },
    ),
  ]);

  const n = (status: ReportStatus) => Number(byStatus.find((row) => row.status === status)?.n ?? 0);
  const minutes = resolution[0]?.minutes;

  return {
    items: rows.map((report) => ({
      report_id: report.report_id,
      code: reportCode(report.report_id),
      target_type: report.target_type,
      reason: report.category,
      reason_label: reasonText(report.category),
      illness: report.illness,
      priority: report.priority,
      status: report.status,
      subject: subjectOf(report),
      reporter: report.reporter ? { user_id: report.reporter.user_id, display_name: report.reporter.display_name } : null,
      assigned_admin: report.assigned_admin ? { user_id: report.assigned_admin.user_id, display_name: report.assigned_admin.display_name } : null,
      auto_hidden: report.auto_hidden,
      created_at: report.created_at,
      resolved_at: report.resolved_at,
      resolution: report.resolution,
    })),
    counts: { open: n("OPEN"), in_review: n("UNDER_REVIEW"), resolved: n("RESOLVED") + n("DISMISSED"), urgent },
    average_resolution_minutes: minutes == null ? null : Math.round(Number(minutes)),
    page: query.page,
    limit: query.limit,
    total: count,
    total_pages: Math.max(1, Math.ceil(count / query.limit)),
  };
}

function subjectOf(report: Report) {
  if (report.target_type === "REVIEW") return `Review #${report.review_id ?? "deleted"}`;
  if (report.target_type === "USER") {
    const name = report.reported_user && report.reported_user.status !== "DELETED" ? report.reported_user.display_name : "Deleted user";
    return report.food_post ? `${name} · ${report.food_post.title}` : name;
  }
  return report.food_post?.title ?? "Deleted post";
}

// ---------------------------------------------------------------------------
// One report
// ---------------------------------------------------------------------------

/** The reported person's track record, for the detail view. */
async function personSummary(userId: number, excludeReportId: number) {
  const [user, donations, rating, earlier] = await Promise.all([
    User.findByPk(userId, { attributes: ["user_id", "display_name", "avatar_url", "status", "role", "created_at"] }),
    FoodPost.count({ where: { owner_id: userId, status: "COMPLETED" } }),
    Review.findOne({
      where: { reviewee_id: userId, ...ratingWhere("PROVIDER") },
      attributes: [
        [literal("AVG(rating)"), "average"],
        [literal("COUNT(*)"), "count"],
      ],
      raw: true,
    }) as unknown as Promise<{ average: string | number | null; count: string | number } | null>,
    // Earlier reports about them or their food, by outcome.
    sequelize.query<{ resolution: string | null; status: string; n: string | number }>(
      `SELECT r.resolution, r.status, COUNT(*) AS n FROM reports r
       LEFT JOIN food_posts fp ON fp.food_post_id = r.food_post_id
       WHERE r.report_id <> :excludeReportId
         AND (r.reported_user_id = :userId OR (r.target_type = 'FOOD' AND fp.owner_id = :userId))
       GROUP BY r.resolution, r.status`,
      { replacements: { userId, excludeReportId }, type: QueryTypes.SELECT },
    ),
  ]);
  if (!user) return null;
  const count = (match: (row: { resolution: string | null; status: string }) => boolean) =>
    earlier.filter(match).reduce((sum, row) => sum + Number(row.n), 0);
  return {
    user_id: user.user_id,
    display_name: user.status === "DELETED" ? "Deleted user" : user.display_name,
    avatar_url: user.avatar_url,
    status: user.status,
    is_admin: user.role === "ADMIN",
    joined: user.created_at,
    donations,
    rating: rating?.average != null ? Math.round(Number(rating.average) * 10) / 10 : null,
    review_count: Number(rating?.count ?? 0),
    earlier_reports: {
      total: count(() => true),
      open: count((row) => LIVE.includes(row.status as ReportStatus)),
      dismissed: count((row) => row.status === "DISMISSED"),
      actioned: count((row) => row.status === "RESOLVED" && row.resolution !== "NO_ACTION"),
    },
  };
}

/** GET /api/admin/reports/:id */
export async function getAdminReport(id: number) {
  const report = await Report.findByPk(id, {
    include: [
      { model: User, as: "reporter", attributes: ["user_id", "display_name", "avatar_url", "status"] },
      { model: User, as: "assigned_admin", attributes: ["user_id", "display_name"] },
      { model: ReportImage, as: "images", attributes: ["image_url"] },
      {
        model: Reservation,
        as: "reservation",
        attributes: ["reservation_id", "status", "quantity", "verified_at", "created_at", "receiver_id"],
      },
      {
        model: Review,
        as: "review",
        attributes: ["review_id", "rating", "tags", "comment", "created_at", "hidden_at", "reviewer_id", "reviewee_role"],
      },
      {
        model: FoodPost,
        as: "food_post",
        attributes: [
          "food_post_id",
          "title",
          "owner_id",
          "status",
          "moderation",
          "prepared_at",
          "available_until",
          "total_quantity",
          "reserved_quantity",
          "collected_quantity",
          "quantity_unit",
          "is_vegetarian",
          "created_at",
        ],
        include: [
          { model: FoodCategory, as: "category", attributes: ["name"] },
          { model: FoodImage, as: "images", attributes: ["image_url", "sort_order"] },
        ],
      },
    ],
  });
  if (!report) throw new AppError(404, "Report not found", "NOT_FOUND");

  const events = await ReportEvent.findAll({
    where: { report_id: id },
    include: [{ model: User, as: "actor", attributes: ["display_name"] }],
    order: [["report_event_id", "ASC"]],
  });

  const post = report.food_post;
  // Who the report is about: the post's owner for food, otherwise reported_user_id.
  const personId = report.target_type === "FOOD" ? (post?.owner_id ?? report.reported_user_id) : report.reported_user_id;
  const person = personId ? await personSummary(personId, id) : null;
  const live = LIVE.includes(report.status);
  const canActOnPerson = live && person !== null && !person.is_admin && person.status !== "DELETED";

  return {
    report_id: report.report_id,
    code: reportCode(report.report_id),
    target_type: report.target_type,
    reason: report.category,
    reason_label: reasonText(report.category),
    illness: report.illness,
    auto_hidden: report.auto_hidden,
    priority: report.priority,
    status: report.status,
    description: report.description,
    created_at: report.created_at,
    resolved_at: report.resolved_at,
    resolution: report.resolution,
    resolution_note: report.resolution_note,
    assigned_admin: report.assigned_admin ? { user_id: report.assigned_admin.user_id, display_name: report.assigned_admin.display_name } : null,
    reporter: report.reporter
      ? {
          user_id: report.reporter.user_id,
          display_name: report.reporter.status === "DELETED" ? "Deleted user" : report.reporter.display_name,
          avatar_url: report.reporter.avatar_url,
        }
      : null,
    reservation: report.reservation
      ? {
          reservation_id: report.reservation.reservation_id,
          status: report.reservation.status,
          quantity: report.reservation.quantity,
          verified_at: report.reservation.verified_at,
          created_at: report.reservation.created_at,
        }
      : null,
    food: post
      ? {
          food_post_id: post.food_post_id,
          title: post.title,
          status: post.status,
          moderation: post.moderation,
          category: post.category?.name ?? null,
          is_vegetarian: post.is_vegetarian,
          prepared_at: post.prepared_at,
          available_until: post.available_until,
          created_at: post.created_at,
          quantities: { total: post.total_quantity, reserved: post.reserved_quantity, collected: post.collected_quantity },
          quantity_unit: post.quantity_unit,
          cover_image_url: [...(post.images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.image_url ?? null,
        }
      : null,
    review: report.review
      ? {
          review_id: report.review.review_id,
          rating: report.review.rating,
          tags: report.review.tags ?? [],
          comment: report.review.comment,
          created_at: report.review.created_at,
          hidden: report.review.hidden_at !== null,
        }
      : null,
    person,
    images: (report.images ?? []).map((image) => image.image_url),
    events: events.map((event) => ({
      type: event.event_type,
      note: event.note,
      by: event.actor?.display_name ?? null,
      at: event.created_at,
    })),
    // What the screen can offer.
    actions: {
      dismiss: live,
      resolve: live,
      warn: canActOnPerson,
      suspend: canActOnPerson && person.status !== "SUSPENDED",
      remove_listing: live && report.target_type === "FOOD" && post != null && post.moderation !== "REMOVED",
      hide_review: live && report.target_type === "REVIEW" && report.review != null && report.review.hidden_at === null,
      reopen: !live,
    },
  };
}

// ---------------------------------------------------------------------------
// Status, assignment, notes
// ---------------------------------------------------------------------------

export interface ReportPatch {
  status?: "OPEN" | "UNDER_REVIEW";
  /** "me" assigns it to the admin; null clears it */
  assign?: "me" | null;
  note?: string | null;
}

/** PATCH /api/admin/reports/:id */
export async function updateAdminReport(adminId: number, id: number, patch: ReportPatch, ip: string | null) {
  return sequelize.transaction(async (transaction) => {
    const report = await Report.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
    if (!report) throw new AppError(404, "Report not found", "NOT_FOUND");
    const events: { event_type: string; note: string | null }[] = [];
    let notifyReporter: string | null = null;

    if (patch.status && patch.status !== report.status) {
      const reopening = !LIVE.includes(report.status);
      if (reopening) {
        report.resolved_at = null;
        report.resolution = null;
      }
      events.push({
        event_type: reopening ? "REOPENED" : "STATUS_CHANGED",
        note: `${report.status} → ${patch.status}`,
      });
      if (patch.status === "UNDER_REVIEW" && report.status === "OPEN") notifyReporter = "Your report is being reviewed";
      report.status = patch.status;
      // Picking it up assigns it, unless someone already has it.
      if (patch.status === "UNDER_REVIEW" && !report.assigned_admin_id && patch.assign === undefined) {
        report.assigned_admin_id = adminId;
        events.push({ event_type: "ASSIGNED", note: null });
      }
    }
    if (patch.assign !== undefined) {
      const next = patch.assign === "me" ? adminId : null;
      if (next !== report.assigned_admin_id) {
        report.assigned_admin_id = next;
        events.push({ event_type: next ? "ASSIGNED" : "UNASSIGNED", note: null });
      }
    }
    if (patch.note) events.push({ event_type: "NOTE", note: patch.note });

    if (events.length === 0) return { report_id: id, changed: false };
    await report.save({ transaction });
    await ReportEvent.bulkCreate(
      events.map((event) => ({ report_id: id, actor_user_id: adminId, ...event })),
      { transaction },
    );
    if (events.some((e) => e.event_type !== "NOTE")) {
      await AuditLog.create(
        {
          actor_user_id: adminId,
          action: "REPORT_UPDATED",
          entity_type: "report",
          entity_id: id,
          details: { status: report.status, assigned_admin_id: report.assigned_admin_id, events: events.map((e) => e.event_type) },
          ip_address: ip,
        },
        { transaction },
      );
    }
    if (notifyReporter) {
      await Notification.create(
        {
          user_id: report.reporter_id,
          type: "REPORT_UPDATED",
          title: `${notifyReporter} · ${reportCode(id)}`,
          message: "Our safety team has picked up your report. We'll let you know when it's closed.",
          related_food_post_id: report.food_post_id,
        },
        { transaction },
      );
    }
    return { report_id: id, changed: true };
  });
}

// ---------------------------------------------------------------------------
// Closing a report
// ---------------------------------------------------------------------------

export interface ActionInput {
  type: ReportAction;
  /** Internal resolution note */
  note: string | null;
  /** WARN: the message the person gets */
  message?: string;
  /** REMOVE_LISTING */
  remove_reason?: RemoveReason;
  alert_collected?: boolean;
  /** SUSPEND */
  suspend_reason?: SuspensionReason;
  suspend_days?: 7 | 30 | null;
}

/** POST /api/admin/reports/:id/actions */
export async function actOnReport(adminId: number, id: number, input: ActionInput, ip: string | null) {
  const detail = await getAdminReport(id);
  const can = detail.actions;
  const allowed: Record<ReportAction, boolean> = {
    DISMISS: can.dismiss,
    RESOLVE: can.resolve,
    WARN: can.warn,
    SUSPEND: can.suspend,
    REMOVE_LISTING: can.remove_listing,
    HIDE_REVIEW: can.hide_review,
  };
  if (!LIVE.includes(detail.status)) throw new AppError(409, "This report is already closed", "CLOSED");
  if (!allowed[input.type]) throw new AppError(409, "That action isn't available for this report", "NOT_AVAILABLE");

  const personId = detail.person?.user_id ?? null;
  const ref = `report ${detail.code}`;
  // What the action did (cancelled posts, alerts sent…), kept apart from the report's own fields.
  const effects: Record<string, unknown> = {};

  // 1. The action itself (each has its own transaction, checks and notifications).
  switch (input.type) {
    case "WARN":
      await warnUser(adminId, personId!, input.message!, input.note ? `${ref}: ${input.note}` : ref, ip);
      break;
    case "SUSPEND":
      Object.assign(
        effects,
        await suspendUser(
          adminId,
          personId!,
          { reason: input.suspend_reason!, days: input.suspend_days ?? null, note: `${ref}${input.note ? `: ${input.note}` : ""}` },
          ip,
        ),
      );
      break;
    case "REMOVE_LISTING":
      Object.assign(
        effects,
        await removeFood(
          adminId,
          detail.food!.food_post_id,
          { reason: input.remove_reason!, alert_collected: input.alert_collected ?? false, suspend_provider: false, note: input.note ?? ref },
          ip,
        ),
      );
      break;
    case "HIDE_REVIEW":
      await Review.update({ hidden_at: new Date(), hidden_by: adminId }, { where: { review_id: detail.review!.review_id, hidden_at: null } });
      break;
    case "DISMISS":
      // The listing was hidden automatically for this report: show it again.
      if (detail.auto_hidden && detail.food?.moderation === "HIDDEN") {
        const post = await FoodPost.findByPk(detail.food.food_post_id, { attributes: ["moderation_reason"] });
        if (post?.moderation_reason?.includes(detail.code)) {
          await unhideFood(adminId, detail.food.food_post_id, ip);
          effects.listing_unhidden = true;
        }
      }
      break;
    case "RESOLVE":
      break;
  }

  // 2. Close the report, unless someone else closed it meanwhile.
  const status: ReportStatus = input.type === "DISMISS" ? "DISMISSED" : "RESOLVED";
  await sequelize.transaction(async (transaction) => {
    const [changed] = await Report.update(
      {
        status,
        resolution: RESOLUTION[input.type],
        resolution_note: input.note,
        resolved_at: new Date(),
        assigned_admin_id: literal(`COALESCE(assigned_admin_id, ${Number(adminId)})`),
      },
      { where: { report_id: id, status: LIVE }, transaction },
    );
    if (!changed) throw new AppError(409, "Another admin closed this report just now", "CLOSED");
    await ReportEvent.create(
      { report_id: id, actor_user_id: adminId, event_type: `ACTION_${input.type}`, note: input.note },
      { transaction },
    );
    await AuditLog.create(
      {
        actor_user_id: adminId,
        action: "REPORT_RESOLVED",
        entity_type: "report",
        entity_id: id,
        details: { action: input.type, status, note: input.note, target_type: detail.target_type, person_id: personId, effects },
        ip_address: ip,
      },
      { transaction },
    );
    // The reporter hears it was looked at, never what happened to the other person.
    if (detail.reporter) {
      await Notification.create(
        {
          user_id: detail.reporter.user_id,
          type: "REPORT_CLOSED",
          title: `Your report was reviewed · ${detail.code}`,
          message:
            status === "DISMISSED"
              ? "Thanks for telling us. We looked into it and didn't find a breach of our community rules."
              : "Thanks for telling us. We've reviewed it and taken the appropriate action.",
          related_food_post_id: detail.food?.food_post_id ?? null,
        },
        { transaction },
      );
    }
  });

  return { report_id: id, status, resolution: RESOLUTION[input.type], effects };
}

