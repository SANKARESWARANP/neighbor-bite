// Reporting a problem (wireframe U24). A report is about one of:
//   FOOD   a food post: unsafe, allergen, wrong information, inappropriate
//   USER   a person: a no-show or bad behaviour at a pickup
//   REVIEW a review someone wrote about you
// The page is opened with ?food=, ?reservation= or ?review=, and the server
// works out the target from what the reporter is allowed to report.

import { Op } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { deleteReportImages, saveReportImages } from "../../../middleware/upload";
import {
  AuditLog,
  FoodCategory,
  FoodImage,
  FoodPost,
  HiddenProvider,
  Notification,
  Report,
  ReportEvent,
  ReportImage,
  Reservation,
  Review,
  sequelize,
  Setting,
  User,
} from "../../../models";
import type { FoodPostStatus, ReportPriority, ReportTarget } from "../../../models";

const DAY_MS = 24 * 60 * 60 * 1000;
export const REPORTS_PER_DAY = 10;
export const DETAILS_MIN = 10;
export const DETAILS_MAX = 2000;

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];

/** Reasons, by what the reporter is looking at. */
export const FOOD_REASONS = ["UNSAFE", "ALLERGEN", "WRONG_INFO", "INAPPROPRIATE", "USER_BEHAVIOUR", "OTHER"] as const;
export const USER_REASONS = ["NO_SHOW", "USER_BEHAVIOUR", "OTHER"] as const;
export const REVIEW_REASONS = ["OFFENSIVE_REVIEW", "FALSE_REVIEW", "OTHER"] as const;
export const ALL_REASONS = [...new Set([...FOOD_REASONS, ...USER_REASONS, ...REVIEW_REASONS])];
export type ReportReason = (typeof ALL_REASONS)[number];

export const REASON_TEXT: Record<ReportReason, string> = {
  UNSAFE: "Unsafe or spoiled food",
  ALLERGEN: "Allergen not disclosed",
  WRONG_INFO: "Wrong information",
  INAPPROPRIATE: "Inappropriate listing",
  USER_BEHAVIOUR: "User behaviour",
  NO_SHOW: "No-show",
  OFFENSIVE_REVIEW: "Offensive review",
  FALSE_REVIEW: "False or misleading review",
  OTHER: "Other",
};

export function reportCode(id: number) {
  return `RPT-${String(id).padStart(4, "0")}`;
}

export interface ReportRef {
  food_post_id: number | null;
  reservation_id: number | null;
  review_id: number | null;
}

/** What a report from this user about `ref` would be about. */
interface Resolved {
  /** Before the reason is known: FOOD for a post, USER for a person, REVIEW */
  kind: "FOOD" | "USER" | "REVIEW";
  post: FoodPost | null;
  reservation: Reservation | null;
  review: Review | null;
  /** The person the report is about (the provider for food) */
  person: User | null;
  /** Did the reporter collect food from this post? */
  collected: boolean;
}

const postInclude = [
  { model: User, as: "owner", attributes: ["user_id", "display_name", "avatar_url", "status", "role"] },
  { model: FoodCategory, as: "category", attributes: ["name"] },
  { model: FoodImage, as: "images", attributes: ["image_url", "sort_order"] },
];

/**
 * Works out the target and checks the reporter may report it:
 *   ?review=   a review written about you
 *   ?reservation= a pickup you were part of. The provider reports the
 *              receiver (USER); the receiver reports the food (FOOD)
 *   ?food=     a post you can see, or one you reserved from; not your own
 */
async function resolve(userId: number, ref: ReportRef): Promise<Resolved> {
  if (ref.review_id) {
    const review = await Review.findByPk(ref.review_id, {
      include: [
        { model: User, as: "reviewer", attributes: ["user_id", "display_name", "avatar_url", "status", "role"] },
        { model: Reservation, as: "reservation", include: [{ model: FoodPost, as: "food_post", include: postInclude }] },
      ],
    });
    if (!review || review.reviewee_id !== userId || review.hidden_at) throw new AppError(404, "Review not found", "NOT_FOUND");
    return {
      kind: "REVIEW",
      post: review.reservation?.food_post ?? null,
      reservation: review.reservation ?? null,
      review,
      person: review.reviewer ?? null,
      collected: false,
    };
  }

  if (ref.reservation_id) {
    const reservation = await Reservation.findByPk(ref.reservation_id, {
      include: [
        { model: FoodPost, as: "food_post", include: postInclude },
        { model: User, as: "receiver", attributes: ["user_id", "display_name", "avatar_url", "status", "role"] },
      ],
    });
    const post = reservation?.food_post;
    if (!reservation || !post) throw new AppError(404, "Pickup not found", "NOT_FOUND");
    if (post.owner_id === userId) {
      // The provider reports the receiver.
      return { kind: "USER", post, reservation, review: null, person: reservation.receiver ?? null, collected: false };
    }
    if (reservation.receiver_id === userId) {
      return {
        kind: "FOOD",
        post,
        reservation,
        review: null,
        person: post.owner ?? null,
        collected: reservation.status === "COMPLETED",
      };
    }
    throw new AppError(404, "Pickup not found", "NOT_FOUND");
  }

  if (ref.food_post_id) {
    const post = await FoodPost.findByPk(ref.food_post_id, { include: postInclude });
    if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");
    if (post.owner_id === userId) throw new AppError(400, "You can't report your own food post", "OWN_POST");
    // The reporter's latest pickup from this post, if any (collected ones first).
    const reservations = await Reservation.findAll({
      where: { food_post_id: post.food_post_id, receiver_id: userId },
      order: [["created_at", "DESC"]],
    });
    const reservation = reservations.find((r) => r.status === "COMPLETED") ?? reservations[0] ?? null;
    const visible = OPEN_STATUSES.includes(post.status) && !post.moderation;
    if (!visible && !reservation) throw new AppError(404, "Food post not found", "NOT_FOUND");
    return { kind: "FOOD", post, reservation, review: null, person: post.owner ?? null, collected: reservation?.status === "COMPLETED" };
  }

  throw new AppError(400, "Say what you're reporting: food, reservation or review");
}

function reasonsFor(kind: Resolved["kind"]): readonly ReportReason[] {
  return kind === "FOOD" ? FOOD_REASONS : kind === "USER" ? USER_REASONS : REVIEW_REASONS;
}

/** The stored target: "User behaviour" on a food post is a report about its provider. */
function targetOf(kind: Resolved["kind"], reason: ReportReason): ReportTarget {
  if (kind === "FOOD" && reason === "USER_BEHAVIOUR") return "USER";
  return kind;
}

function priorityOf(target: ReportTarget, reason: ReportReason, illness: boolean): ReportPriority {
  if (target === "FOOD" && (illness || reason === "UNSAFE" || reason === "ALLERGEN")) return "URGENT";
  if (target === "USER") return "HIGH";
  return "NORMAL";
}

/** An earlier report by the same person about the same thing (one per target). */
async function earlierReport(userId: number, target: ReportTarget, r: Resolved) {
  const where =
    target === "FOOD"
      ? { target_type: "FOOD", food_post_id: r.post!.food_post_id }
      : target === "REVIEW"
        ? { target_type: "REVIEW", review_id: r.review!.review_id }
        : {
            target_type: "USER",
            reported_user_id: r.person?.user_id ?? 0,
            ...(r.reservation ? { reservation_id: r.reservation.reservation_id } : { food_post_id: r.post?.food_post_id ?? 0 }),
          };
  return Report.findOne({ where: { reporter_id: userId, ...where }, attributes: ["report_id", "status", "created_at"] });
}

/** Admin setting: hide a listing as soon as someone who collected it reports illness. On unless turned off. */
async function autoHideOnIllness() {
  const setting = await Setting.findByPk("reports");
  return setting?.setting_value?.auto_hide_on_illness !== false;
}

// ---------------------------------------------------------------------------
// The report page
// ---------------------------------------------------------------------------

/** GET /api/reports/context?food|reservation|review: what the report page shows. */
export async function reportContext(userId: number, ref: ReportRef) {
  const r = await resolve(userId, ref);
  const post = r.post;
  const person = r.person && r.person.status !== "DELETED" ? r.person : null;
  const reasons = reasonsFor(r.kind);
  const earlier = await Promise.all(
    [...new Set(reasons.map((reason) => targetOf(r.kind, reason)))].map(async (target) => {
      const found = await earlierReport(userId, target, r);
      return [target, found ? { report_id: found.report_id, code: reportCode(found.report_id), status: found.status } : null] as const;
    }),
  );
  const alreadyHidden = person ? (await HiddenProvider.count({ where: { user_id: userId, provider_id: person.user_id } })) > 0 : false;

  return {
    kind: r.kind,
    reasons: reasons.map((value) => ({ value, label: REASON_TEXT[value], target: targetOf(r.kind, value) })),
    // An earlier report by you, per target; a second one is refused.
    already_reported: Object.fromEntries(earlier),
    illness_question: r.kind === "FOOD",
    collected: r.collected,
    food: post
      ? {
          food_post_id: post.food_post_id,
          title: post.title,
          category: post.category?.name ?? null,
          created_at: post.created_at,
          cover_image_url: [...(post.images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.image_url ?? null,
        }
      : null,
    person: person ? { user_id: person.user_id, display_name: person.display_name, avatar_url: person.avatar_url } : null,
    reservation: r.reservation
      ? { reservation_id: r.reservation.reservation_id, status: r.reservation.status, quantity: r.reservation.quantity }
      : null,
    review: r.review ? { review_id: r.review.review_id, rating: r.review.rating, comment: r.review.comment, created_at: r.review.created_at } : null,
    // "Hide this provider's listings from me" makes sense for food and for providers.
    can_hide_provider: person !== null && r.kind === "FOOD" && person.role !== "ADMIN",
    provider_hidden: alreadyHidden,
  };
}

export interface ReportInput extends ReportRef {
  reason: ReportReason;
  illness: boolean;
  details: string;
  hide_provider: boolean;
}

/** POST /api/reports (multipart: the fields + up to 3 "images") */
export async function createReport(userId: number, input: ReportInput, files: Express.Multer.File[], ip: string | null) {
  const r = await resolve(userId, input);
  if (!reasonsFor(r.kind).includes(input.reason)) {
    throw new AppError(400, `reason must be one of: ${reasonsFor(r.kind).join(", ")}`);
  }
  const target = targetOf(r.kind, input.reason);
  if (target === "USER" && !r.person) throw new AppError(409, "This account no longer exists", "USER_GONE");
  if (r.person && r.person.user_id === userId) throw new AppError(400, "You can't report yourself", "SELF");
  const illness = target === "FOOD" && input.illness;

  const earlier = await earlierReport(userId, target, r);
  if (earlier) {
    throw new AppError(409, `You've already reported this (${reportCode(earlier.report_id)})`, "ALREADY_REPORTED", {
      report_id: earlier.report_id,
    });
  }
  const today = await Report.count({ where: { reporter_id: userId, created_at: { [Op.gte]: new Date(Date.now() - DAY_MS) } } });
  if (today >= REPORTS_PER_DAY) {
    throw new AppError(429, `You can send up to ${REPORTS_PER_DAY} reports a day. If someone is in danger, call your local emergency number.`, "REPORT_LIMIT");
  }

  const priority = priorityOf(target, input.reason, illness);
  const autoHide = illness && r.collected && (await autoHideOnIllness());
  const imageUrls = files.length ? await saveReportImages(files) : [];

  let result: { report: Report; hidden: boolean };
  try {
    result = await sequelize.transaction(async (transaction) => {
      const report = await Report.create(
        {
          reporter_id: userId,
          target_type: target,
          food_post_id: r.post?.food_post_id ?? null,
          reservation_id: r.reservation?.reservation_id ?? null,
          reported_user_id: target === "FOOD" ? (r.post?.owner_id ?? null) : (r.person?.user_id ?? null),
          review_id: r.review?.review_id ?? null,
          category: input.reason,
          description: input.details,
          illness,
          priority,
        },
        { transaction },
      );
      if (imageUrls.length) {
        await ReportImage.bulkCreate(imageUrls.map((image_url) => ({ report_id: report.report_id, image_url })), { transaction });
      }
      await ReportEvent.create({ report_id: report.report_id, actor_user_id: userId, event_type: "CREATED" }, { transaction });

      // Illness reported by someone who collected it: hide the listing while it's checked.
      let hidden = false;
      if (autoHide && r.post) {
        const post = await FoodPost.findByPk(r.post.food_post_id, { lock: transaction.LOCK.UPDATE, transaction });
        if (post && OPEN_STATUSES.includes(post.status) && !post.moderation) {
          await post.update(
            { moderation: "HIDDEN", moderation_reason: `Automatic: illness report ${reportCode(report.report_id)}`, moderated_at: new Date() },
            { transaction },
          );
          await report.update({ auto_hidden: true }, { transaction });
          await ReportEvent.create(
            { report_id: report.report_id, actor_user_id: null, event_type: "AUTO_HIDDEN", note: "Listing hidden from discovery (illness report)" },
            { transaction },
          );
          await AuditLog.create(
            {
              actor_user_id: null,
              action: "FOOD_POST_HIDDEN",
              entity_type: "food_post",
              entity_id: post.food_post_id,
              details: { reason: `Automatic: illness report ${reportCode(report.report_id)}`, report_id: report.report_id, automatic: true },
              ip_address: ip,
            },
            { transaction },
          );
          await Notification.create(
            {
              user_id: post.owner_id,
              type: "FOOD_POST_HIDDEN",
              title: "Your food post is hidden while we review it",
              message: `The NeighborBite team has hidden ${post.title} from Find food while they check a report. Reservations already made still stand.`,
              related_food_post_id: post.food_post_id,
            },
            { transaction },
          );
          hidden = true;
        }
      }

      if (input.hide_provider && r.kind === "FOOD" && r.person && r.person.role !== "ADMIN") {
        await HiddenProvider.findOrCreate({ where: { user_id: userId, provider_id: r.person.user_id }, transaction });
      }

      await Notification.create(
        {
          user_id: userId,
          type: "REPORT_RECEIVED",
          title: `Report received · ${reportCode(report.report_id)}`,
          message:
            priority === "URGENT"
              ? "Thanks for telling us. Urgent reports are reviewed first. If someone feels unwell, please seek medical help."
              : "Thanks for telling us. Our safety team will review it, usually within 2 hours.",
          related_food_post_id: r.post?.food_post_id ?? null,
          related_reservation_id: r.reservation?.reservation_id ?? null,
        },
        { transaction },
      );
      // Urgent ones reach every admin straight away.
      if (priority === "URGENT") {
        const admins = await User.findAll({ where: { role: "ADMIN", status: "ACTIVE" }, attributes: ["user_id"], transaction });
        await Notification.bulkCreate(
          admins.map((admin) => ({
            user_id: admin.user_id,
            type: "REPORT_URGENT",
            title: `Urgent report: ${REASON_TEXT[input.reason]}${illness ? " · illness" : ""}`,
            message: `${r.post?.title ?? "A listing"} · ${reportCode(report.report_id)}${hidden ? " · listing hidden automatically" : ""}`,
            related_food_post_id: r.post?.food_post_id ?? null,
          })),
          { transaction },
        );
      }
      return { report, hidden };
    });
  } catch (error) {
    await deleteReportImages(imageUrls);
    throw error;
  }

  return {
    report_id: result.report.report_id,
    code: reportCode(result.report.report_id),
    priority,
    listing_hidden: result.hidden,
  };
}

// ---------------------------------------------------------------------------
// My reports
// ---------------------------------------------------------------------------

/** GET /api/reports/mine: the reporter sees the status, never the action taken. */
export async function listMyReports(userId: number) {
  const rows = await Report.findAll({
    where: { reporter_id: userId },
    include: [
      { model: FoodPost, as: "food_post", attributes: ["food_post_id", "title"] },
      { model: User, as: "reported_user", attributes: ["display_name", "status"] },
    ],
    order: [["created_at", "DESC"]],
    limit: 20,
  });
  return rows.map((report) => ({
    report_id: report.report_id,
    code: reportCode(report.report_id),
    target_type: report.target_type,
    subject:
      report.target_type === "FOOD"
        ? (report.food_post?.title ?? "Deleted post")
        : report.target_type === "REVIEW"
          ? "A review about you"
          : report.reported_user && report.reported_user.status !== "DELETED"
            ? report.reported_user.display_name
            : "Deleted user",
    reason: report.category,
    reason_label: REASON_TEXT[report.category as ReportReason] ?? report.category,
    status: report.status,
    created_at: report.created_at,
  }));
}

// ---------------------------------------------------------------------------
// Hidden providers
// ---------------------------------------------------------------------------

/** GET /api/me/hidden-providers */
export async function listHiddenProviders(userId: number) {
  const rows = await HiddenProvider.findAll({
    where: { user_id: userId },
    include: [{ model: User, as: "provider", attributes: ["user_id", "display_name", "avatar_url", "status"] }],
    order: [["created_at", "DESC"]],
  });
  return rows.map((row) => {
    const provider = (row as HiddenProvider & { provider?: User }).provider;
    return {
      user_id: row.provider_id,
      display_name: provider && provider.status !== "DELETED" ? provider.display_name : "Deleted user",
      avatar_url: provider?.avatar_url ?? null,
      hidden_at: row.created_at,
    };
  });
}

/** DELETE /api/me/hidden-providers/:id */
export async function unhideProvider(userId: number, providerId: number) {
  await HiddenProvider.destroy({ where: { user_id: userId, provider_id: providerId } });
}
