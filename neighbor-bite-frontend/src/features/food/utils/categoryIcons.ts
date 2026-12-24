import type { IconName } from '../../../shared/icons/Icon';

/** The icons admins can give a category (the server accepts the same names). */
export const CATEGORY_ICONS: { value: IconName; label: string }[] = [
  { value: 'flame', label: 'Cooked meal' },
  { value: 'bread', label: 'Bakery' },
  { value: 'leaf', label: 'Fresh produce' },
  { value: 'box', label: 'Packaged' },
  { value: 'snow', label: 'Chilled' },
  { value: 'star', label: 'Treats' },
  { value: 'cup', label: 'Drinks' },
  { value: 'tag', label: 'Other' },
];

/** The category's icon, if it's one the app can draw. */
export function categoryIcon(icon: string | null | undefined): IconName | null {
  return CATEGORY_ICONS.find((option) => option.value === icon)?.value ?? null;
}
