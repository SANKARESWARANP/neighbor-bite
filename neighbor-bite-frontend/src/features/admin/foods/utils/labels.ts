import type { AdminFoodDetail, PostFilter, RemoveReason } from '../types/adminFoods.types';

export const FILTERS: { value: PostFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'AVAILABLE', label: 'Available' },
  { value: 'PARTIALLY_RESERVED', label: 'Partially' },
  { value: 'FULLY_RESERVED', label: 'Fully' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'removed', label: 'Removed' },
];

export function isFilter(value: string | null): value is PostFilter {
  return FILTERS.some((f) => f.value === value);
}

export const REMOVE_REASONS: { value: RemoveReason; label: string }[] = [
  { value: 'UNSAFE_ILLNESS', label: 'Unsafe food: illness reported' },
  { value: 'ALLERGEN_MISREPRESENTED', label: 'Allergen misrepresentation' },
  { value: 'FRAUDULENT', label: 'Fraudulent listing' },
  { value: 'POLICY_VIOLATION', label: 'Policy violation' },
];

export function removeReasonLabel(code: unknown) {
  return REMOVE_REASONS.find((r) => r.value === code)?.label ?? 'Not recorded';
}

// Same codes as the report form (services/public/reports/reports.service.ts).
const REPORT_CATEGORIES: Record<string, string> = {
  UNSAFE: 'Unsafe or spoiled food',
  ALLERGEN: 'Allergen not disclosed',
  WRONG_INFO: 'Wrong information',
  INAPPROPRIATE: 'Inappropriate listing',
  USER_BEHAVIOUR: 'User behaviour',
  NO_SHOW: 'No-show',
  OFFENSIVE_REVIEW: 'Offensive review',
  FALSE_REVIEW: 'False or misleading review',
  OTHER: 'Other',
};

export function reportCategoryLabel(code: string) {
  return REPORT_CATEGORIES[code] ?? code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');
}

export function historyTitle(entry: AdminFoodDetail['history'][number]) {
  const by = entry.by ?? 'Someone';
  const d = entry.details ?? {};
  switch (entry.action) {
    case 'FOOD_POST_HIDDEN':
      return `${by} hid the post${typeof d.reason === 'string' ? `: ${d.reason}` : ''}`;
    case 'FOOD_POST_UNHIDDEN':
      return `${by} made the post visible again`;
    case 'FOOD_POST_REMOVED':
      return `${by} removed the post · ${removeReasonLabel(d.reason)}`;
    case 'FOOD_POST_CANCELLED':
      if (d.by === 'admin') return d.reason === 'OWNER_SUSPENDED' ? 'Cancelled when the provider was suspended' : 'Cancelled by the removal';
      return `${by} cancelled the post`;
    case 'FOOD_POST_EXPIRED':
      return 'Expired (deadline passed)';
    case 'FOOD_POST_UPDATED':
      return `${by} edited the post`;
    default:
      return entry.action;
  }
}

export function deadline(value: string) {
  const date = new Date(value);
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86400e3);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === today.toDateString()) return `Today ${time}`;
  if (date.toDateString() === tomorrow.toDateString()) return `Tomorrow ${time}`;
  return `${date.toLocaleDateString([], { day: '2-digit', month: 'short' })} ${time}`;
}
