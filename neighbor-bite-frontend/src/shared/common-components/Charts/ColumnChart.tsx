import { useState } from 'react';
import './Charts.scss';

export interface Column {
  key: string;
  /** Under the column, e.g. "Mon" or "Nov". */
  label: string;
  value: number;
  /** The tooltip's bold line, e.g. "3 pickups". */
  title: string;
  /** The tooltip's second line, e.g. "Monday, 21 Dec". */
  detail?: string;
}

interface ColumnChartProps {
  columns: Column[];
  /** Height of the tallest column, in px. */
  height?: number;
  /** For screen readers: the table that holds every value. */
  table: { caption: string; headers: string[]; rows: (string | number)[][] };
}

/**
 * Vertical columns for one series: one color, no legend. Only the tallest
 * column is labelled; every value shows on hover and keyboard focus, and in the
 * table for screen readers. Columns are capped at 24px wide with a rounded top.
 */
export function ColumnChart({ columns, height = 110, table }: ColumnChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(0, ...columns.map((c) => c.value));
  const peak = max > 0 ? columns.findIndex((c) => c.value === max) : -1;

  return (
    <div className="cc-chart">
      <div className="cc-plot" style={{ height: height + 22 }} onPointerLeave={() => setActive(null)}>
        {columns.map((column, index) => {
          const barHeight = max > 0 ? Math.round((column.value / max) * height) : 0;
          return (
            <div
              key={column.key}
              className={`cc-col${active === index ? ' is-active' : ''}`}
              tabIndex={0}
              aria-label={[column.detail ?? column.label, column.title].join(': ')}
              onPointerEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
            >
              <div className="cc-track">
                {index === peak && active !== index && <span className="cc-cap">{column.value}</span>}
                {barHeight > 0 && <span className="cc-bar" style={{ height: barHeight }} />}
              </div>
              {active === index && (
                <div className="cc-tip" role="tooltip">
                  <b>{column.title}</b>
                  {column.detail && <small>{column.detail}</small>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="cc-axis" aria-hidden="true">
        {columns.map((column) => (
          <span key={column.key}>{column.label}</span>
        ))}
      </div>

      <table className="sr-only">
        <caption>{table.caption}</caption>
        <thead>
          <tr>
            {table.headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default ColumnChart;
