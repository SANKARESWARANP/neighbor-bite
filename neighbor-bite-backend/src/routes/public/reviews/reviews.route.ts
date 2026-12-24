import { Router } from "express";
import {
  getGivenReviews,
  getPendingReviews,
  getReceivedReviews,
  getReviewSummary,
  patchReview,
  postReview,
} from "../../../controllers/public/reviews/reviews.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";

const reviewRoutes = Router();

reviewRoutes.use(AuthRequest);

reviewRoutes.get("/summary", getReviewSummary);
reviewRoutes.get("/pending", getPendingReviews);
reviewRoutes.get("/received", getReceivedReviews);
reviewRoutes.get("/given", getGivenReviews);
reviewRoutes.post("/", postReview);
reviewRoutes.patch("/:id", patchReview);

export default reviewRoutes;
