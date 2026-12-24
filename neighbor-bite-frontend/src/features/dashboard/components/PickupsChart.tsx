import { ColumnChart } from '../../../shared/common-components/Charts/ColumnChart';

const DAY_MS = 24 * 60 * 60 * 1000;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Pickups from the viewer's posts per day over the last 7 days (local time), oldest first. */
export function PickupsChart({ recent, now }: { recent: { verified_at: string; quantity: number }[]; now: number }) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const days = [];
  for (let back = 6; back >= 0; back--) {
    const start = new Date(today.getTime() - back * DAY_MS);
    // Day lengths vary around daylight-saving changes, so step by calendar date.
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const inDay = recent.filter((r) => {
      const at = new Date(r.verified_at).getTime();
      return at >= start.getTime() && at < end.getTime();
    });
    const long = start.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
    const units = inDay.reduce((sum, r) => sum + r.quantity, 0);
    days.push({
      key: start.toISOString(),
      label: back === 0 ? 'Today' : start.toLocaleDateString([], { weekday: 'short' }),
      value: inDay.length,
      title: plural(inDay.length, 'pickup'),
      detail: `${units > 0 ? `${plural(units, 'item')} · ` : ''}${long}`,
      long,
      units,
    });
  }

  return (
    <ColumnChart
      columns={days}
      table={{
        caption: 'Pickups from your posts, last 7 days',
        headers: ['Day', 'Pickups', 'Items'],
        rows: days.map((d) => [d.long, d.value, d.units]),
      }}
    />
  );
}
