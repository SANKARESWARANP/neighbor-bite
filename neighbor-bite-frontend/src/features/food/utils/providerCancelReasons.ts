import type { PostCancelReason, ProviderCancelReason } from '../types/food.types';

/** Why a provider cancels someone's reservation. Shared by the cancel dialog and the activity list. */
export const PROVIDER_CANCEL_REASONS: { value: ProviderCancelReason; label: string }[] = [
  { value: 'RECEIVER_LATE', label: "Receiver didn't arrive in time" },
  { value: 'FOOD_UNAVAILABLE', label: 'Food no longer available' },
  { value: 'QUANTITY_TOO_LARGE', label: 'Requested quantity is too large' },
  { value: 'OTHER', label: 'Other' },
];

/** Why a provider cancels a whole food post. */
export const POST_CANCEL_REASONS: { value: PostCancelReason; label: string }[] = [
  { value: 'FOOD_UNAVAILABLE', label: 'Food is no longer available' },
  { value: 'QUALITY_CONCERN', label: 'Food quality or safety concern' },
  { value: 'POSTED_BY_MISTAKE', label: 'Posted by mistake' },
  { value: 'OTHER', label: 'Other' },
];

/** The label for a post cancel reason, or null for "Other" and unknown codes. */
export function postCancelReasonLabel(reason: string | null) {
  // Set when an admin suspends the owner (their open posts are cancelled) or removes the post.
  if (reason === 'OWNER_SUSPENDED' || reason === 'ADMIN_REMOVED') return 'Removed by the NeighborBite team';
  const found = POST_CANCEL_REASONS.find((r) => r.value === reason);
  return found && found.value !== 'OTHER' ? found.label : null;
}
