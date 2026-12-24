import type { HistoryEntry, SuspensionReason, UserFilter, UserSort } from '../types/adminUsers.types';

export const SUSPENSION_REASONS: { value: SuspensionReason; label: string }[] = [
  { value: 'NO_SHOWS', label: 'Repeated no-shows or abuse' },
  { value: 'UNSAFE_FOOD', label: 'Unsafe food posted' },
  { value: 'FRAUD_SPAM', label: 'Fraud or spam' },
  { value: 'HARASSMENT', label: 'Harassment' },
  { value: 'OTHER', label: 'Other' },
];

export function reasonLabel(reason: string | null | undefined) {
  return SUSPENSION_REASONS.find((r) => r.value === reason)?.label ?? 'Not recorded';
}

export const FILTERS: { value: UserFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'flagged', label: 'Flagged' },
];

export const SORTS: { value: UserSort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'reports', label: 'Most reports' },
  { value: 'no_shows', label: 'Most no-shows' },
];

export function isFilter(value: string | null): value is UserFilter {
  return FILTERS.some((f) => f.value === value);
}

export function isSort(value: string | null): value is UserSort {
  return SORTS.some((s) => s.value === value);
}

export function historyTitle(entry: HistoryEntry) {
  const by = entry.by ?? 'An admin';
  switch (entry.action) {
    case 'USER_SUSPENDED': {
      const until = entry.details?.until ? `until ${shortDate(String(entry.details.until))}` : 'permanently';
      return `${by} suspended the account ${until} · ${reasonLabel(entry.details?.reason as string)}`;
    }
    case 'USER_REACTIVATED':
      return `${by} reactivated the account`;
    case 'USER_SUSPENSION_ENDED':
      return 'Suspension ended (time ran out)';
    case 'USER_WARNED':
      return `${by} sent a warning`;
    case 'ADMIN_VIEWED_CONTACT':
      return `${by} viewed the contact details`;
  }
}

export function shortDate(value: string) {
  return new Date(value).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
}

export function dateTime(value: string) {
  return new Date(value).toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
