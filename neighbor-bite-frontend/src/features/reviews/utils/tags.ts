import type { ReviewRole } from '../types/reviews.types';

/** Same codes as the server (services/public/reviews/reviews.service.ts). */
export const TAG_LABELS: Record<string, string> = {
  GOOD_QUALITY: 'Good quality',
  WELL_PACKED: 'Well packed',
  ON_TIME: 'On time',
  FRIENDLY: 'Friendly',
  AS_DESCRIBED: 'As described',
  POLITE: 'Polite',
  OWN_BAG: 'Brought own bag',
};

export const tagLabel = (tag: string) => TAG_LABELS[tag] ?? tag;

/** The tags for each side being reviewed (same as the server). */
export const REVIEW_TAGS: Record<ReviewRole, readonly string[]> = {
  PROVIDER: ['GOOD_QUALITY', 'WELL_PACKED', 'ON_TIME', 'FRIENDLY', 'AS_DESCRIBED'],
  RECEIVER: ['ON_TIME', 'POLITE', 'OWN_BAG'],
};

/** "as provider": the side the reviewed person was on. */
export const roleTag = (role: ReviewRole) => (role === 'PROVIDER' ? 'as provider' : 'as receiver');

export const RATING_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

export function shortDay(value: string) {
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return 'today';
  if (date.toDateString() === new Date(today.getTime() - 86400e3).toDateString()) return 'yesterday';
  return date.toLocaleDateString([], { day: '2-digit', month: 'short', ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}
