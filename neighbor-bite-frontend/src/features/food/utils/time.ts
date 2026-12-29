const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// `now` is always passed in (from a state that ticks), so components stay pure.

/** "9:30 PM" today, "Tomorrow 11:00 AM", "Yesterday 6:00 PM", or "Fri, 14 Nov 9:30 PM". */
export function dayAndTime(date: Date, now: number, withTimeWhenFar = false) {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const days = Math.floor((date.getTime() - startOfToday.getTime()) / DAY_MS);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days === -1) return `Yesterday ${time}`;
  const day = date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return withTimeWhenFar ? `${day}, ${time}` : day;
}

/** Short deadline for cards: "9:30 PM" today, otherwise like dayAndTime. */
export function deadlineLabel(until: Date, now: number) {
  return dayAndTime(until, now).replace(/^Today /, '');
}

/** "45 min left" in the last hour, "Closing" once passed, otherwise null. */
export function minutesLeft(until: Date, now: number) {
  const left = until.getTime() - now;
  if (left <= 0) return 'Closing';
  if (left < HOUR_MS) return `${Math.ceil(left / MINUTE_MS)} min left`;
  return null;
}

/** "2h 14m left", "3 days left", or null when the time has passed. */
export function timeLeft(until: Date, now: number) {
  const left = until.getTime() - now;
  if (left <= 0) return null;
  if (left >= 2 * DAY_MS) return `${Math.floor(left / DAY_MS)} days left`;
  // Round up to whole minutes before splitting, so 4h 59m 30s is "5h left", not "4h 60m left".
  const total = Math.ceil(left / MINUTE_MS);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} min left`;
  return minutes === 0 ? `${hours}h left` : `${hours}h ${minutes}m left`;
}

/** "just now", "25 min ago", "3 hr ago", "2 days ago". */
export function timeAgo(date: Date, now: number) {
  const ago = now - date.getTime();
  if (ago < MINUTE_MS) return 'just now';
  if (ago < HOUR_MS) return `${Math.floor(ago / MINUTE_MS)} min ago`;
  if (ago < DAY_MS) return `${Math.floor(ago / HOUR_MS)} hr ago`;
  const days = Math.floor(ago / DAY_MS);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
