import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { ColumnChart, type Column } from '../../../shared/common-components/Charts/ColumnChart';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { getAdminOverview, type AdminOverview } from '../api/adminOverview.api';
import '../../reservations/pages/Reservations.scss';
import './AdminHomePage.scss';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function shortWeekday(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    short: dt.toLocaleDateString([], { weekday: 'short', timeZone: 'UTC' }),
    full: dt.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }),
  };
}

// /admin: Admin overview dashboard (A01) with platform KPIs, 7-day pickup trend, and priority report queue.
export default function AdminHomePage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getAdminOverview(controller.signal)
      .then((data) => {
        setOverview(data);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(getApiError(err, 'Could not load admin overview.').message);
      });
    return () => controller.abort();
  }, [attempt]);

  const loading = !overview && !error;
  const openReportCount = overview ? overview.reports.open + overview.reports.under_review : 0;

  const chartColumns: Column[] = (overview?.pickups.daily ?? []).map((pt) => {
    const day = shortWeekday(pt.date);
    return {
      key: pt.date,
      label: day.short,
      value: pt.pickups,
      title: `${plural(pt.pickups, 'pickup')} (${plural(pt.portions, 'portion')})`,
      detail: day.full,
    };
  });

  return (
    <div className="ao-page">
      <div className="ao-head">
        <div>
          <h1>Admin overview</h1>
          <p>Platform health, recent pickups, and urgent moderation items.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((a) => a + 1)}>
          Refresh
        </Button>
      </div>

      {error && (
        <Alert variant="danger" className="res-gap-bot">
          {error}{' '}
          <button type="button" className="ao-more" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </Alert>
      )}

      {loading && <div className="ao-card">Loading platform metrics…</div>}

      {overview && (
        <>
          <div className="ao-kpis">
            <Link to="/admin/users" className="ao-kpi">
              <div className="ao-kpi-top">
                <span>Users</span>
                <Icon name="user" size="sm" />
              </div>
              <div className="ao-kpi-val">{overview.users.total}</div>
              <div className="ao-kpi-sub">
                {overview.users.active} active · {overview.users.suspended} suspended · +{overview.users.new_7d} this week
              </div>
            </Link>

            <Link to="/admin/food-posts" className="ao-kpi">
              <div className="ao-kpi-top">
                <span>Live food posts</span>
                <Icon name="box" size="sm" />
              </div>
              <div className="ao-kpi-val">{overview.foods.live}</div>
              <div className="ao-kpi-sub">
                {overview.foods.total} total · {overview.foods.hidden} hidden · +{overview.foods.posted_7d} this week
              </div>
            </Link>

            <div className="ao-kpi">
              <div className="ao-kpi-top">
                <span>Portions saved</span>
                <Icon name="bag" size="sm" />
              </div>
              <div className="ao-kpi-val">{overview.pickups.portions_saved}</div>
              <div className="ao-kpi-sub">
                {plural(overview.pickups.completed_total, 'pickup')} ({overview.pickups.completed_7d} this week) ·{' '}
                {overview.pickups.active_reservations} active
              </div>
            </div>

            <Link to="/admin/reports" className={`ao-kpi${overview.reports.urgent > 0 ? ' is-alert' : ''}`}>
              <div className="ao-kpi-top">
                <span>Open reports</span>
                <Icon name="flag" size="sm" />
              </div>
              <div className="ao-kpi-val">{openReportCount}</div>
              <div className="ao-kpi-sub">
                {overview.reports.urgent} urgent · {overview.reports.under_review} in review
              </div>
            </Link>
          </div>

          <div className="ao-grid">
            <section className="ao-card">
              <div className="ao-card-head">
                <h2>Pickups (last 7 days)</h2>
                <span className="ao-kpi-sub">{plural(overview.pickups.completed_7d, 'completed pickup')}</span>
              </div>
              <ColumnChart
                columns={chartColumns}
                table={{
                  caption: 'Completed pickups in the last 7 days',
                  headers: ['Day', 'Pickups'],
                  rows: chartColumns.map((c) => [c.detail ?? c.label, c.value]),
                }}
              />
            </section>

            <section className="ao-card">
              <div className="ao-card-head">
                <h2>Priority report queue</h2>
                <Link to="/admin/reports" className="ao-more">
                  View all
                </Link>
              </div>
              {overview.reports.queue.length === 0 ? (
                <div className="ao-empty">No open or in-review reports right now.</div>
              ) : (
                <div className="ao-queue">
                  {overview.reports.queue.map((item) => (
                    <Link
                      key={item.report_id}
                      to={`/admin/reports?report=${item.report_id}`}
                      className="ao-queue-row"
                    >
                      <div className="ao-queue-info">
                        <b>
                          {item.code} · {item.reason}
                        </b>
                        <small>
                          {item.target_type} · {item.status.replace('_', ' ')}
                        </small>
                      </div>
                      <span
                        className={`ao-pill${
                          item.priority === 'URGENT' ? ' is-urgent' : item.priority === 'HIGH' ? ' is-high' : ''
                        }`}
                      >
                        {item.priority}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      <div className="ao-links">
        <Link to="/admin/users" className="res-card res-row">
          <span className="res-row-icon done">
            <Icon name="user" size="sm" />
          </span>
          <span className="res-row-text">
            <b>Users</b>
            <small>Search accounts, review automatic flags, and warn, suspend or reactivate users</small>
          </span>
          <Icon name="right" size="sm" />
        </Link>

        <Link to="/admin/reports" className="res-card res-row">
          <span className="res-row-icon done">
            <Icon name="flag" size="sm" />
          </span>
          <span className="res-row-text">
            <b>Reports</b>
            <small>Work through reports about food, users and reviews: urgent first</small>
          </span>
          <Icon name="right" size="sm" />
        </Link>

        <Link to="/admin/food-posts" className="res-card res-row">
          <span className="res-row-icon done">
            <Icon name="box" size="sm" />
          </span>
          <span className="res-row-text">
            <b>Food posts</b>
            <small>Review flagged and reported posts, hide them while you check, or remove unsafe food</small>
          </span>
          <Icon name="right" size="sm" />
        </Link>

        <Link to="/admin/reservations" className="res-card res-row">
          <span className="res-row-icon done">
            <Icon name="ticket" size="sm" />
          </span>
          <span className="res-row-text">
            <b>Reservations</b>
            <small>Look up any reservation, see how it ended, or cancel one that's still active</small>
          </span>
          <Icon name="right" size="sm" />
        </Link>

        <Link to="/admin/categories" className="res-card res-row">
          <span className="res-row-icon done">
            <Icon name="tag" size="sm" />
          </span>
          <span className="res-row-text">
            <b>Food categories</b>
            <small>Add, rename, reorder or deactivate categories, and set each one's shelf-life limit</small>
          </span>
          <Icon name="right" size="sm" />
        </Link>

        <Link to="/admin/settings" className="res-card res-row">
          <span className="res-row-icon done">
            <Icon name="sliders" size="sm" />
          </span>
          <span className="res-row-text">
            <b>Platform settings</b>
            <small>Limits for posts and reservations, AI features, security and maintenance mode</small>
          </span>
          <Icon name="right" size="sm" />
        </Link>

        <Link to="/admin/audit-logs" className="res-card res-row">
          <span className="res-row-icon done">
            <Icon name="file" size="sm" />
          </span>
          <span className="res-row-text">
            <b>Audit logs</b>
            <small>See who did what: sign-ins, reservations, moderation and settings changes</small>
          </span>
          <Icon name="right" size="sm" />
        </Link>
      </div>
    </div>
  );
}
