import './Charts.scss';

interface BarListProps {
  /** Largest first reads best; the order given is kept. */
  rows: { label: string; value: number }[];
  /** e.g. (n) => `${n} items` for the screen-reader text. */
  describe: (value: number) => string;
  caption: string;
}

/**
 * Horizontal bars for one series: one color, no legend. Each bar is named on
 * its left and ends in its value, so nothing is hidden behind a hover.
 */
export function BarList({ rows, describe, caption }: BarListProps) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul className="bl-list" aria-label={caption}>
      {rows.map((row) => (
        <li key={row.label} className="bl-row" aria-label={`${row.label}: ${describe(row.value)}`}>
          <span className="bl-label" title={row.label}>
            {row.label}
          </span>
          <span className="bl-track" aria-hidden="true">
            <span className="bl-bar" style={{ width: max > 0 ? `${(row.value / max) * 100}%` : 0 }} />
          </span>
          <span className="bl-value" aria-hidden="true">
            {row.value}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default BarList;
