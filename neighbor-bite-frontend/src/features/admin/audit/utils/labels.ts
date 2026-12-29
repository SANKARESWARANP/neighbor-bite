import { reservationRef } from '../../../reservations/utils/reservationText';
import type { AuditLogItem } from '../api/auditLogs.api';

export const AREAS = [
  { value: '', label: 'All areas' },
  { value: 'sign_in', label: 'Sign-in & passwords' },
  { value: 'users', label: 'Users' },
  { value: 'food', label: 'Food posts' },
  { value: 'reservations', label: 'Reservations' },
  { value: 'reports', label: 'Reports' },
  { value: 'categories', label: 'Categories' },
  { value: 'system', label: 'Settings & exports' },
];

export const ACTORS = [
  { value: '', label: 'Everyone' },
  { value: 'admins', label: 'Admins' },
  { value: 'users', label: 'Users' },
  { value: 'system', label: 'System' },
];

export const PERIODS = [
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'All time' },
];
export const DEFAULT_PERIOD = '7';

type Tone = 'plain' | 'good' | 'warn' | 'bad';

const ACTIONS: Record<string, { label: string; tone?: Tone }> = {
  USER_SIGNED_IN: { label: 'Signed in' },
  LOGIN_LOCKED: { label: 'Login locked: too many wrong passwords', tone: 'bad' },
  PASSWORD_CHANGED: { label: 'Changed password', tone: 'warn' },
  USER_SUSPENDED: { label: 'Suspended user', tone: 'bad' },
  USER_REACTIVATED: { label: 'Reactivated user', tone: 'good' },
  USER_SUSPENSION_ENDED: { label: 'Suspension ended' },
  USER_WARNED: { label: 'Warned user', tone: 'warn' },
  ADMIN_VIEWED_CONTACT: { label: 'Viewed contact details', tone: 'warn' },
  USERS_EXPORTED: { label: 'Exported users', tone: 'warn' },
  ACCOUNT_DEACTIVATED: { label: 'Deactivated own account' },
  ACCOUNT_REACTIVATED: { label: 'Reactivated own account' },
  ACCOUNT_DELETED: { label: 'Deleted own account', tone: 'warn' },
  FOOD_POST_UPDATED: { label: 'Edited food post' },
  FOOD_POST_CANCELLED: { label: 'Cancelled food post', tone: 'warn' },
  FOOD_POST_EXPIRED: { label: 'Food post expired' },
  FOOD_POST_HIDDEN: { label: 'Hid food post', tone: 'warn' },
  FOOD_POST_UNHIDDEN: { label: 'Made food post visible', tone: 'good' },
  FOOD_POST_REMOVED: { label: 'Removed food post', tone: 'bad' },
  RESERVATION_CREATED: { label: 'Reserved food' },
  RESERVATION_CANCELLED: { label: 'Cancelled reservation', tone: 'warn' },
  RESERVATION_COMPLETED: { label: 'Verified pickup', tone: 'good' },
  RESERVATION_EXPIRED: { label: 'Reservation expired' },
  RESERVATIONS_EXPORTED: { label: 'Exported reservations', tone: 'warn' },
  REPORT_UPDATED: { label: 'Updated report' },
  REPORT_RESOLVED: { label: 'Closed report', tone: 'good' },
  CATEGORY_CREATED: { label: 'Added category' },
  CATEGORY_UPDATED: { label: 'Edited category' },
  CATEGORY_DELETED: { label: 'Deleted category', tone: 'warn' },
  CATEGORIES_REORDERED: { label: 'Reordered categories' },
  SETTINGS_UPDATED: { label: 'Changed settings', tone: 'warn' },
  AUDIT_LOG_EXPORTED: { label: 'Exported audit log', tone: 'warn' },
};

export function actionLook(action: string): { label: string; tone: Tone } {
  const known = ACTIONS[action];
  if (known) return { label: known.label, tone: known.tone ?? 'plain' };
  const words = action.toLowerCase().replace(/_/g, ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), tone: 'plain' };
}

/** Who did it, when nobody was logged in. */
export function noActorName(action: string) {
  return action === 'LOGIN_LOCKED' ? 'Not signed in' : 'System';
}

/** What the entry is about: its code, name and admin page. */
export function aboutEntity({ entity_type: type, entity_id: id, entity_name: name }: AuditLogItem) {
  if (!type || id === null) return null;
  switch (type) {
    case 'user':
      return { code: `USR-${id}`, name, link: `/admin/users?user=${id}` };
    case 'food_post':
      return { code: `FD-${id}`, name, link: `/admin/food-posts?post=${id}` };
    case 'report':
      return { code: `RPT-${String(id).padStart(4, '0')}`, name, link: `/admin/reports?report=${id}` };
    case 'reservation':
      return { code: reservationRef(id), name, link: `/admin/reservations?reservation=${id}` };
    default:
      return { code: `#${id}`, name, link: null };
  }
}
