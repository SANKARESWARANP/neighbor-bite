import { apiGet, apiPatch, apiPost } from '../../../shared/utils/api/client';
import type { PendingReview, ReviewInput, ReviewPage, ReviewRole, ReviewSummary } from '../types/reviews.types';

export async function getReviewSummary(): Promise<ReviewSummary> {
  return (await apiGet<{ data: ReviewSummary }>('/api/reviews/summary')).data;
}

export async function getPendingReviews(): Promise<PendingReview[]> {
  return (await apiGet<{ data: { items: PendingReview[] } }>('/api/reviews/pending')).data.items;
}

export async function getReceivedReviews(page: number, role?: ReviewRole): Promise<ReviewPage> {
  const query = new URLSearchParams({ page: String(page) });
  if (role) query.set('role', role);
  return (await apiGet<{ data: ReviewPage }>(`/api/reviews/received?${query}`)).data;
}

export async function getGivenReviews(page: number): Promise<ReviewPage> {
  return (await apiGet<{ data: ReviewPage }>(`/api/reviews/given?page=${page}`)).data;
}

export async function submitReview(reservationId: number, input: ReviewInput) {
  return (await apiPost<{ data: { review_id: number } }>('/api/reviews', { reservation_id: reservationId, ...input })).data;
}

export async function editReview(reviewId: number, input: ReviewInput) {
  await apiPatch(`/api/reviews/${reviewId}`, input);
}
