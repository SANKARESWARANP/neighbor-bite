import type { Column } from '../../../shared/common-components/Charts/ColumnChart';
import type { MonthValue, StatsPeriod } from '../types/summary.types';

export const PERIODS: { value: StatsPeriod; label: string; previous: string | null }[] = [
  { value: '6m', label: 'Last 6 months', previous: 'the previous 6 months' },
  { value: 'year', label: 'This year', previous: 'the same time last year' },
  { value: 'all', label: 'All time', previous: null },
];

export function isPeriod(value: string | null): value is StatsPeriod {
  return PERIODS.some((p) => p.value === value);
}

/** "2026-11" -> a Date on the 1st of that month (local). */
function monthDate(month: string) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1);
}

/** Chart columns for a monthly series. Adds the year to labels when the months span more than one. */
export function monthColumns(rows: MonthValue[], title: (value: number) => string): Column[] {
  const years = new Set(rows.map((r) => r.month.slice(0, 4)));
  return rows.map((row) => {
    const date = monthDate(row.month);
    return {
      key: row.month,
      label: date.toLocaleDateString([], years.size > 1 ? { month: 'short', year: '2-digit' } : { month: 'short' }),
      value: row.value,
      title: title(row.value),
      detail: date.toLocaleDateString([], { month: 'long', year: 'numeric' }),
    };
  });
}

export function monthName(month: string) {
  return monthDate(month).toLocaleDateString([], { month: 'long', year: 'numeric' });
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
