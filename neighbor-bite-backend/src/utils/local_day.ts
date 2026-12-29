export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Midnight today for someone whose browser reports tzOffset: JavaScript's
 * getTimezoneOffset(), the minutes to add to local time to get UTC.
 */
export function startOfToday(tzOffset: number) {
  const offset = tzOffset * 60 * 1000;
  return new Date(Math.floor((Date.now() - offset) / DAY_MS) * DAY_MS + offset);
}
