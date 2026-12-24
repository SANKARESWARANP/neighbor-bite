import type { ReportPriority, ReportTab } from '../types/adminReports.types';

export const TABS: { value: ReportTab; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'in_review', label: 'In review' },
  { value: 'resolved', label: 'Resolved' },
];

export const isTab = (value: string | null): value is ReportTab => TABS.some((t) => t.value === value);

export const PRIORITY_LABELS: Record<ReportPriority, string> = { URGENT: 'Urgent', HIGH: 'High', NORMAL: 'Normal' };
export const isPriority = (value: string | null): value is ReportPriority => value === 'URGENT' || value === 'HIGH' || value === 'NORMAL';

export const RESOLUTION_LABELS: Record<string, string> = {
  DISMISSED: 'Dismissed',
  WARNED: 'Warning sent',
  LISTING_REMOVED: 'Listing removed',
  SUSPENDED: 'Account suspended',
  REVIEW_HIDDEN: 'Review hidden',
  NO_ACTION: 'Resolved, no further action',
};

export const EVENT_LABELS: Record<string, string> = {
  CREATED: 'Report filed',
  AUTO_HIDDEN: 'Listing hidden automatically',
  STATUS_CHANGED: 'Status changed',
  REOPENED: 'Reopened',
  ASSIGNED: 'Assigned',
  UNASSIGNED: 'Unassigned',
  NOTE: 'Note',
  ACTION_DISMISS: 'Dismissed',
  ACTION_WARN: 'Warning sent',
  ACTION_REMOVE_LISTING: 'Listing removed',
  ACTION_SUSPEND: 'Account suspended',
  ACTION_HIDE_REVIEW: 'Review hidden',
  ACTION_RESOLVE: 'Resolved',
};

/** "12 min", "3 h", "2 d" */
export function age(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} d`;
}

/** "1 h 40 min" */
export function duration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h >= 48) return `${Math.round(h / 24)} days`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
