import type { ReviewRole } from "../../../models";

/**
 * The reviews a rating is made of: visible ones (not hidden by an admin) that
 * the user received on one side. A provider's rating counts only reviews from
 * people who collected their food, and the other way round.
 */
export function ratingWhere(role: ReviewRole) {
  return { reviewee_role: role, hidden_at: null };
}
