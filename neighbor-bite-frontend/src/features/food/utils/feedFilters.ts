import type { FeedParams, FeedSort, VegFilter } from '../types/food.types';

/** The filters the drawer edits. They are applied only when the user taps "Show results". */
export interface FeedFilterValues {
  sort: FeedSort;
  veg: VegFilter;
  radius_km: number;
  category_ids: number[];
  available_now: boolean;
  exclude_allergen_ids: number[];
}

export const SORT_OPTIONS: { value: FeedSort; label: string }[] = [
  { value: 'nearest', label: 'Nearest first' },
  { value: 'recent', label: 'Recently posted' },
  { value: 'deadline', label: 'Deadline soonest' },
  { value: 'quantity', label: 'Most available' },
];

export const VEG_OPTIONS: { value: VegFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'veg', label: 'Veg' },
  { value: 'nonveg', label: 'Non-veg' },
];

export const DEFAULT_RADIUS_KM = 5;
export const MAX_RADIUS_KM = 25;
export const PAGE_SIZE = 9;

/*
 * The filters live in the URL so a filtered list can be shared or bookmarked:
 *   /feed?q=rice&category=1,2&veg=veg&radius=10&available=all&no=3,5&sort=deadline&page=2
 * Anything missing falls back to the user's saved preferences (on the server).
 */

function ids(value: string | null) {
  if (!value) return [];
  return value
    .split(',')
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0);
}

export function readFeedParams(search: URLSearchParams): FeedParams & {
  q: string;
  category_ids: number[];
  available_now: boolean;
  exclude_allergen_ids: number[];
  page: number;
} {
  const veg = search.get('veg');
  const sort = search.get('sort');
  const radius = Number(search.get('radius'));
  const page = Number(search.get('page'));

  return {
    q: search.get('q')?.trim() ?? '',
    category_ids: ids(search.get('category')),
    veg: VEG_OPTIONS.some((option) => option.value === veg) ? (veg as VegFilter) : undefined,
    radius_km: Number.isInteger(radius) && radius >= 1 && radius <= MAX_RADIUS_KM ? radius : undefined,
    available_now: search.get('available') !== 'all',
    exclude_allergen_ids: ids(search.get('no')),
    sort: SORT_OPTIONS.some((option) => option.value === sort) ? (sort as FeedSort) : undefined,
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

/** URL changes for a set of drawer values (null deletes the key). */
export function filtersToUrl(values: FeedFilterValues): Record<string, string | null> {
  return {
    sort: values.sort === 'nearest' ? null : values.sort,
    veg: values.veg,
    radius: String(values.radius_km),
    category: values.category_ids.length ? values.category_ids.join(',') : null,
    available: values.available_now ? null : 'all',
    no: values.exclude_allergen_ids.length ? values.exclude_allergen_ids.join(',') : null,
  };
}

export const FILTER_KEYS = ['sort', 'veg', 'radius', 'category', 'available', 'no'] as const;
