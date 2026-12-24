// The tiles use the dashboard's KPI styles.
import '../../dashboard/pages/Dashboard.scss';

interface StatTileProps {
  label: string;
  value: number;
  /** Small text after the value, e.g. "92%". */
  suffix?: string;
  detail: string;
}

/** One headline number with a line of context (a KPI tile). */
export function StatTile({ label, value, suffix, detail }: StatTileProps) {
  return (
    <div className="dash-kpi sum-tile">
      <span className="dash-kpi-label">{label}</span>
      <span className="dash-kpi-value">
        {value}
        {suffix && <small>{suffix}</small>}
      </span>
      <span className="dash-kpi-detail">{detail}</span>
    </div>
  );
}
