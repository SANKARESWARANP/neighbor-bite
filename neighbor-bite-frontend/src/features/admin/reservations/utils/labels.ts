import { postCancelReasonLabel, PROVIDER_CANCEL_REASONS } from '../../../food/utils/providerCancelReasons';
import type {
  AdminCancelReason,
  ReservationFilter,
  ReservationHistoryEntry,
  ReservationPeriod,
} from '../types/adminReservations.types';

export const FILTERS: { value: ReservationFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ACTIVE', label: 'Reserved' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'CANCELLED_BY_RECEIVER', label: 'Receiver cancelled' },
  { value: 'CANCELLED_BY_PROVIDER', label: 'Provider cancelled' },
  { value: 'CANCELLED_BY_POST', label: 'Post cancelled' },
  { value: 'CANCELLED_BY_ADMIN', label: 'Admin cancelled' },
];

export function isFilter(value: string | null): value is ReservationFilter {
  return FILTERS.some((f) => f.value === value);
}

export const PERIODS: { value: ReservationPeriod; label: string }[] = [
  { value: 'all', label: 'Any time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

export function isPeriod(value: string | null): value is ReservationPeriod {
  return PERIODS.some((p) => p.value === value);
}

export const CANCEL_REASONS: { value: AdminCancelReason; label: string }[] = [
  { value: 'SUSPICIOUS_ACTIVITY', label: 'Suspicious activity by the receiver' },
  { value: 'RULES_BROKEN', label: 'Breaks the community rules' },
  { value: 'ON_REQUEST', label: 'The receiver or provider asked' },
  { value: 'OTHER', label: 'Other' },
];

const RECEIVER_REASONS: Record<string, string> = {
  CANT_MAKE_IT: "Couldn't get there in time",
  FOUND_ELSEWHERE: 'Found food elsewhere',
  BY_MISTAKE: 'Reserved by mistake',
  OTHER: 'Other',
};

function reasonLabel(by: unknown, reason: unknown) {
  if (typeof reason !== 'string') return null;
  if (by === 'admin') {
    return reason === 'ACCOUNT_SUSPENDED' ? 'Account suspended' : (CANCEL_REASONS.find((r) => r.value === reason)?.label ?? null);
  }
  if (by === 'provider') return PROVIDER_CANCEL_REASONS.find((r) => r.value === reason)?.label ?? null;
  return RECEIVER_REASONS[reason] ?? null;
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** What happened, and the reason, message or note under it. */
export function historyText({ action, by: name, details }: ReservationHistoryEntry): { title: string; detail: string | null } {
  const by = name ?? 'Someone';
  const d = details ?? {};
  switch (action) {
    case 'RESERVATION_COMPLETED':
      return { title: `${by} verified the pickup`, detail: text(d.method) };
    case 'RESERVATION_EXPIRED':
      return { title: 'Not collected before the deadline', detail: null };
    case 'RESERVATION_CANCELLED': {
      const role = d.by === 'admin' || d.by === 'provider' || d.by === 'receiver' ? ` (${d.by})` : '';
      const message = text(d.message);
      const note = text(d.note);
      return {
        title: `${by}${role} cancelled it`,
        detail: [reasonLabel(d.by, d.reason), message && `"${message}"`, note && `Note: ${note}`].filter(Boolean).join(' · ') || null,
      };
    }
    case 'FOOD_POST_CANCELLED': {
      const message = text(d.message);
      return {
        title: `${by} cancelled the whole post`,
        detail: [postCancelReasonLabel(text(d.reason)), message && `"${message}"`].filter(Boolean).join(' · ') || null,
      };
    }
    default:
      return { title: action, detail: null };
  }
}

/** "41 min", or "3 h 5 min" from an hour up. */
export function duration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}
