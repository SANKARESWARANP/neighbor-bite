import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import type { ReviewRole } from "../../../models";
import {
  COMMENT_MAX,
  createReview,
  listGivenReviews,
  listPendingReviews,
  listReceivedReviews,
  reviewSummary,
  updateReview,
  type ReviewInput,
} from "../../../services/public/reviews/reviews.service";

function positiveId(value: unknown, field: string) {
  const text = String(value ?? "");
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 2147483647) {
    throw new AppError(400, `${field} must be a positive whole number`);
  }
  return Number(text);
}

function pageOf(value: unknown) {
  if (value === undefined) return 1;
  const page = Number(value);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw new AppError(400, "page must be 1 or more");
  return page;
}

function reviewInput(body: Record<string, unknown> | undefined): ReviewInput {
  const { rating, tags = [], comment = null } = body ?? {};
  if (!Number.isInteger(rating) || (rating as number) < 1 || (rating as number) > 5) {
    throw new AppError(400, "rating must be a whole number from 1 to 5");
  }
  if (!Array.isArray(tags) || tags.length > 10 || tags.some((tag) => typeof tag !== "string")) {
    throw new AppError(400, "tags must be a list of tag codes");
  }
  if (comment !== null && typeof comment !== "string") throw new AppError(400, "comment must be text");
  if (typeof comment === "string" && comment.length > COMMENT_MAX * 2) throw new AppError(400, `comment must be at most ${COMMENT_MAX} characters`);
  return { rating: rating as number, tags: tags as string[], comment: comment as string | null };
}

// GET /api/reviews/summary
export const getReviewSummary = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await reviewSummary(req.user!.id) });
};

// GET /api/reviews/pending
export const getPendingReviews = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: { items: await listPendingReviews(req.user!.id) } });
};

// GET /api/reviews/received?role=PROVIDER|RECEIVER&page
export const getReceivedReviews = async (req: AuthenticatedRequest, res: Response) => {
  const role = req.query.role;
  if (role !== undefined && role !== "PROVIDER" && role !== "RECEIVER") throw new AppError(400, "role must be PROVIDER or RECEIVER");
  const data = await listReceivedReviews(req.user!.id, (role as ReviewRole | undefined) ?? null, pageOf(req.query.page));
  return res.status(200).json({ data });
};

// GET /api/reviews/given?page
export const getGivenReviews = async (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ data: await listGivenReviews(req.user!.id, pageOf(req.query.page)) });
};

// POST /api/reviews { reservation_id, rating, tags, comment }
export const postReview = async (req: AuthenticatedRequest, res: Response) => {
  const reservationId = positiveId(req.body?.reservation_id, "reservation_id");
  const data = await createReview(req.user!.id, reservationId, reviewInput(req.body));
  return res.status(201).json({ message: "Review submitted", data });
};

// PATCH /api/reviews/:id { rating, tags, comment }
export const patchReview = async (req: AuthenticatedRequest, res: Response) => {
  const data = await updateReview(req.user!.id, positiveId(req.params.id, "id"), reviewInput(req.body));
  return res.status(200).json({ message: "Review updated", data });
};
