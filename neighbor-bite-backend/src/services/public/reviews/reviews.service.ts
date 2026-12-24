// Reviews (wireframe U23). After a pickup is verified (reservation COMPLETED),
// each side can review the other once: the receiver rates the provider, the
// provider rates the receiver. Reviews can be edited for 7 days.

import { literal, Op, QueryTypes, UniqueConstraintError } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { FoodPost, Notification, Reservation, Review, sequelize, User } from "../../../models";
import type { ReviewRole } from "../../../models";
import { hasProfanity } from "../../../utils/profanity";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long after the pickup a review can still be written */
export const REVIEW_WINDOW_DAYS = 30;
/** How long a review can be edited */
export const EDIT_DAYS = 7;
export const COMMENT_MAX = 1000;

/** Tags by the side being reviewed. */
export const REVIEW_TAGS: Record<ReviewRole, readonly string[]> = {
  PROVIDER: ["GOOD_QUALITY", "WELL_PACKED", "ON_TIME", "FRIENDLY", "AS_DESCRIBED"],
  RECEIVER: ["ON_TIME", "POLITE", "OWN_BAG"],
};

const PAGE_SIZE = 10;

export interface ReviewInput {
  rating: number;
  tags: string[];
  comment: string | null;
}

/** Checks the tags and comment; returns the cleaned values. */
function cleanInput(role: ReviewRole, input: ReviewInput) {
  const allowed = REVIEW_TAGS[role];
  const bad = input.tags.filter((tag) => !allowed.includes(tag));
  if (bad.length) throw new AppError(400, `tags must be from: ${allowed.join(", ")}`);
  const comment = input.comment?.trim() || null;
  if (comment && comment.length > COMMENT_MAX) throw new AppError(400, `comment must be at most ${COMMENT_MAX} characters`);
  if (comment && hasProfanity(comment)) {
    throw new AppError(400, "Please remove the offensive language from your review. Reviews are public.", "PROFANITY");
  }
  return { rating: input.rating, tags: [...new Set(input.tags)], comment };
}

const pickupTime = (r: Reservation) => r.verified_at ?? r.updated_at;

// ---------------------------------------------------------------------------
// To review
// ---------------------------------------------------------------------------

/**
 * Completed pickups from the last 30 days that the user hasn't reviewed yet,
 * on either side. The other person must still have an account.
 */
async function pendingRows(userId: number) {
  const since = new Date(Date.now() - REVIEW_WINDOW_DAYS * DAY_MS);
  return Reservation.findAll({
    where: {
      status: "COMPLETED",
      [Op.and]: [
        { [Op.or]: [{ receiver_id: userId }, { "$food_post.owner_id$": userId }] },
        literal(`COALESCE(Reservation.verified_at, Reservation.updated_at) >= ${sequelize.escape(since)}`),
        literal(`NOT EXISTS (SELECT 1 FROM reviews x WHERE x.reservation_id = Reservation.reservation_id AND x.reviewer_id = ${Number(userId)})`),
        // Not with yourself (shouldn't happen) and not with deleted accounts.
        literal(`Reservation.receiver_id <> \`food_post\`.\`owner_id\``),
      ],
    },
    include: [
      {
        model: FoodPost,
        as: "food_post",
        required: true,
        attributes: ["food_post_id", "title", "quantity_unit", "owner_id"],
        include: [{ model: User, as: "owner", required: true, attributes: ["user_id", "display_name", "avatar_url", "status"] }],
      },
      { model: User, as: "receiver", required: true, attributes: ["user_id", "display_name", "avatar_url", "status"] },
    ],
    order: [[literal("COALESCE(Reservation.verified_at, Reservation.updated_at)"), "DESC"]],
    limit: 50,
    subQuery: false,
  });
}

/** GET /api/reviews/pending */
export async function listPendingReviews(userId: number) {
  const rows = await pendingRows(userId);
  return rows
    .map((r) => {
      const post = r.food_post!;
      const iAmReceiver = r.receiver_id === userId;
      const other = iAmReceiver ? post.owner! : r.receiver!;
      return { r, post, iAmReceiver, other };
    })
    .filter(({ other }) => other.status !== "DELETED")
    .map(({ r, post, iAmReceiver, other }) => ({
      reservation_id: r.reservation_id,
      // The side the other person was on: what you rate them as.
      role: (iAmReceiver ? "PROVIDER" : "RECEIVER") as ReviewRole,
      other: { user_id: other.user_id, display_name: other.display_name, avatar_url: other.avatar_url },
      post: { food_post_id: post.food_post_id, title: post.title },
      quantity: r.quantity,
      quantity_unit: post.quantity_unit,
      collected_at: pickupTime(r),
      review_by: new Date(pickupTime(r).getTime() + REVIEW_WINDOW_DAYS * DAY_MS),
      tags: REVIEW_TAGS[iAmReceiver ? "PROVIDER" : "RECEIVER"],
    }));
}

// ---------------------------------------------------------------------------
// Write and edit
// ---------------------------------------------------------------------------

/** POST /api/reviews */
export async function createReview(userId: number, reservationId: number, input: ReviewInput) {
  const reservation = await Reservation.findByPk(reservationId, {
    include: [
      {
        model: FoodPost,
        as: "food_post",
        attributes: ["food_post_id", "title", "owner_id"],
        include: [{ model: User, as: "owner", attributes: ["user_id", "display_name", "status"] }],
      },
      { model: User, as: "receiver", attributes: ["user_id", "display_name", "status"] },
    ],
  });
  const post = reservation?.food_post;
  const iAmReceiver = reservation?.receiver_id === userId;
  const iAmProvider = post?.owner_id === userId;
  if (!reservation || !post || (!iAmReceiver && !iAmProvider)) throw new AppError(404, "Pickup not found", "NOT_FOUND");
  if (reservation.status !== "COMPLETED") {
    throw new AppError(409, "You can review once the pickup has been verified", "NOT_COMPLETED");
  }
  if (Date.now() - pickupTime(reservation).getTime() > REVIEW_WINDOW_DAYS * DAY_MS) {
    throw new AppError(409, `Reviews can be written up to ${REVIEW_WINDOW_DAYS} days after the pickup`, "TOO_LATE");
  }

  const role: ReviewRole = iAmReceiver ? "PROVIDER" : "RECEIVER";
  const reviewee = iAmReceiver ? post.owner! : reservation.receiver!;
  if (reviewee.status === "DELETED") throw new AppError(409, "This account no longer exists", "REVIEWEE_DELETED");
  const values = cleanInput(role, input);

  try {
    return await sequelize.transaction(async (transaction) => {
      const review = await Review.create(
        {
          reservation_id: reservationId,
          reviewer_id: userId,
          reviewee_id: reviewee.user_id,
          reviewee_role: role,
          ...values,
        },
        { transaction },
      );
      const reviewer = await User.findByPk(userId, { attributes: ["display_name"], transaction });
      await Notification.create(
        {
          user_id: reviewee.user_id,
          type: "REVIEW_RECEIVED",
          title: `${reviewer?.display_name ?? "Someone"} rated you ${values.rating} ★`,
          message: `For ${post.title}${values.comment ? `: "${values.comment.slice(0, 120)}${values.comment.length > 120 ? "…" : ""}"` : ""}`,
          related_food_post_id: post.food_post_id,
          related_reservation_id: reservationId,
        },
        { transaction },
      );
      return { review_id: review.review_id };
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new AppError(409, "You've already reviewed this pickup", "ALREADY_REVIEWED");
    }
    throw error;
  }
}

/** PATCH /api/reviews/:id (your own, within 7 days) */
export async function updateReview(userId: number, reviewId: number, input: ReviewInput) {
  const review = await Review.findByPk(reviewId);
  if (!review || review.reviewer_id !== userId) throw new AppError(404, "Review not found", "NOT_FOUND");
  if (review.hidden_at) throw new AppError(409, "This review was removed by the NeighborBite team", "HIDDEN");
  if (Date.now() - review.created_at.getTime() > EDIT_DAYS * DAY_MS) {
    throw new AppError(409, `Reviews can only be edited for ${EDIT_DAYS} days`, "EDIT_CLOSED");
  }
  const values = cleanInput(review.reviewee_role, input);
  await review.update({ ...values, updated_at: new Date() });
  return { review_id: review.review_id };
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

function shape(review: Review, viewerId: number) {
  const post = review.reservation?.food_post;
  const mine = review.reviewer_id === viewerId;
  const other = mine ? review.reviewee : review.reviewer;
  const deleted = !other || other.status === "DELETED";
  return {
    review_id: review.review_id,
    reservation_id: review.reservation_id,
    role: review.reviewee_role,
    rating: review.rating,
    tags: review.tags ?? [],
    comment: review.comment,
    created_at: review.created_at,
    updated_at: review.updated_at,
    other: deleted
      ? { user_id: null, display_name: "Deleted user", avatar_url: null }
      : { user_id: other.user_id, display_name: other.display_name, avatar_url: other.avatar_url },
    post: post ? { food_post_id: post.food_post_id, title: post.title } : null,
    hidden: review.hidden_at !== null,
    can_edit: mine && !review.hidden_at && Date.now() - review.created_at.getTime() <= EDIT_DAYS * DAY_MS,
  };
}

const REVIEW_INCLUDES = [
  { model: User, as: "reviewer", attributes: ["user_id", "display_name", "avatar_url", "status"] },
  { model: User, as: "reviewee", attributes: ["user_id", "display_name", "avatar_url", "status"] },
  {
    model: Reservation,
    as: "reservation",
    attributes: ["reservation_id"],
    include: [{ model: FoodPost, as: "food_post", attributes: ["food_post_id", "title"] }],
  },
];

/** GET /api/reviews/received?role&page. Hidden reviews aren't shown. */
export async function listReceivedReviews(userId: number, role: ReviewRole | null, page: number) {
  const where = { reviewee_id: userId, hidden_at: null, ...(role ? { reviewee_role: role } : {}) };
  const { count, rows } = await Review.findAndCountAll({
    where,
    include: REVIEW_INCLUDES,
    order: [["created_at", "DESC"], ["review_id", "DESC"]],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
    distinct: true,
  });
  return { items: rows.map((r) => shape(r, userId)), page, total: count, total_pages: Math.max(1, Math.ceil(count / PAGE_SIZE)) };
}

/** GET /api/reviews/given?page. Includes reviews an admin hid, marked as such. */
export async function listGivenReviews(userId: number, page: number) {
  const { count, rows } = await Review.findAndCountAll({
    where: { reviewer_id: userId },
    include: REVIEW_INCLUDES,
    order: [["created_at", "DESC"], ["review_id", "DESC"]],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
    distinct: true,
  });
  return { items: rows.map((r) => shape(r, userId)), page, total: count, total_pages: Math.max(1, Math.ceil(count / PAGE_SIZE)) };
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

/** GET /api/reviews/summary: tab counts, and the ratings the user received. */
export async function reviewSummary(userId: number) {
  const [pending, given, byRole, distribution, tagRows] = await Promise.all([
    pendingRows(userId),
    Review.count({ where: { reviewer_id: userId } }),
    sequelize.query<{ role: ReviewRole; average: string | number; count: string | number }>(
      `SELECT reviewee_role AS role, AVG(rating) AS average, COUNT(*) AS count FROM reviews
       WHERE reviewee_id = :userId AND hidden_at IS NULL GROUP BY reviewee_role`,
      { replacements: { userId }, type: QueryTypes.SELECT },
    ),
    sequelize.query<{ rating: number; count: string | number }>(
      `SELECT rating, COUNT(*) AS count FROM reviews WHERE reviewee_id = :userId AND hidden_at IS NULL GROUP BY rating`,
      { replacements: { userId }, type: QueryTypes.SELECT },
    ),
    sequelize.query<{ tag: string; count: string | number }>(
      `SELECT t.tag, COUNT(*) AS count FROM reviews r,
         JSON_TABLE(r.tags, '$[*]' COLUMNS (tag VARCHAR(30) PATH '$')) t
       WHERE r.reviewee_id = :userId AND r.hidden_at IS NULL
       GROUP BY t.tag ORDER BY count DESC, t.tag LIMIT 5`,
      { replacements: { userId }, type: QueryTypes.SELECT },
    ),
  ]);

  const round = (n: number) => Math.round(n * 10) / 10;
  const roles = Object.fromEntries(
    (["PROVIDER", "RECEIVER"] as ReviewRole[]).map((role) => {
      const row = byRole.find((r) => r.role === role);
      return [role, { average: row ? round(Number(row.average)) : null, count: Number(row?.count ?? 0) }];
    }),
  ) as Record<ReviewRole, { average: number | null; count: number }>;
  const received = roles.PROVIDER.count + roles.RECEIVER.count;
  const total = byRole.reduce((sum, r) => sum + Number(r.average) * Number(r.count), 0);

  return {
    counts: {
      to_review: pending.filter((r) => (r.receiver_id === userId ? r.food_post!.owner! : r.receiver!).status !== "DELETED").length,
      received,
      given,
    },
    rating: {
      average: received ? round(total / received) : null,
      count: received,
      by_role: roles,
      // 5★ down to 1★
      distribution: [5, 4, 3, 2, 1].map((stars) => ({
        stars,
        count: Number(distribution.find((d) => Number(d.rating) === stars)?.count ?? 0),
      })),
      top_tags: tagRows.map((t) => ({ tag: t.tag, count: Number(t.count) })),
    },
  };
}
