import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Select } from '../../../shared/common-components/Select/Select';
import { Icon } from '../../../shared/icons/Icon';
import type { StatsPeriod } from '../types/summary.types';
import { PERIODS } from '../utils/periods';

interface SummaryHeaderProps {
  title: string;
  crumb: string;
  subtitle: string;
  period: StatsPeriod;
  onPeriod: (period: StatsPeriod) => void;
  /** Extra buttons beside the period, e.g. Export. */
  actions?: ReactNode;
}

/** Breadcrumb, title, the switch between the two summaries, and the period filter (scopes the whole page). */
export function SummaryHeader({ title, crumb, subtitle, period, onPeriod, actions }: SummaryHeaderProps) {
  return (
    <>
      <nav className="res-crumbs" aria-label="Breadcrumb">
        <Link to="/app">Dashboard</Link>
        <Icon name="right" size="sm" />
        <span className="current">{crumb}</span>
      </nav>
      <div className="res-head">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <div className="sum-controls">
          <Select
            aria-label="Period"
            className="sum-period"
            value={period}
            onChange={(e) => onPeriod(e.target.value as StatsPeriod)}
            options={PERIODS.map((p) => ({ value: p.value, label: p.label }))}
          />
          {actions}
        </div>
      </div>
      <div className="res-tabs">
        <NavLink to={`/app/summary/donations${period === '6m' ? '' : `?period=${period}`}`} className={({ isActive }) => (isActive ? 'on' : '')}>
          Donations
        </NavLink>
        <NavLink to={`/app/summary/collections${period === '6m' ? '' : `?period=${period}`}`} className={({ isActive }) => (isActive ? 'on' : '')}>
          Collections
        </NavLink>
      </div>
    </>
  );
}
