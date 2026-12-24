import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { BarList } from '../../../shared/common-components/Charts/BarList';
import { ColumnChart } from '../../../shared/common-components/Charts/ColumnChart';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { downloadDonationsCsv, getDonationStats } from '../api/summary.api';
import { SummaryHeader } from '../components/SummaryHeader';
import { StatTile } from '../components/StatTile';
import { useStats } from '../utils/useStats';
import { monthColumns, monthName, PERIODS, plural } from '../utils/periods';
import '../../reservations/pages/Reservations.scss';
import '../../food/pages/MyFoodPosts.scss';
import './Summary.scss';

// /app/summary/donations: what the viewer has shared, for posts created in the period.
export default function DonationSummaryPage() {
  const { period, setPeriod, stats, loading, error, retry } = useStats(getDonationStats);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      await downloadDonationsCsv(period);
    } catch (err) {
      setExportError(getApiError(err, 'Could not export. Please try again.').message);
    } finally {
      setExporting(false);
    }
  }

  const t = stats?.totals;
  const previousLabel = PERIODS.find((p) => p.value === period)!.previous;

  return (
    <div className="res-page sum-page">
      <SummaryHeader
        title="My donation summary"
        crumb="Donation summary"
        subtitle="What you've shared through NeighborBite"
        period={period}
        onPeriod={setPeriod}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={exportCsv}
            isLoading={exporting}
            disabled={!t || t.posts === 0}
            icon={<Icon name="download" size="sm" />}
          >
            Export CSV
          </Button>
        }
      />

      {exportError && (
        <Alert variant="danger" className="res-gap">
          {exportError}
        </Alert>
      )}
      {error && (
        <Alert variant="danger" className="res-gap">
          <div className="res-alert-row">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={retry}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {!stats || !t ? (
        !error && <div className="res-skeleton tall" aria-busy="true" />
      ) : t.posts === 0 ? (
        <div className="res-empty">
          <div className="res-empty-icon">
            <Icon name="box" size="lg" />
          </div>
          <h3>No food posts in this period</h3>
          <p>When you share food, what was collected and by how many people shows up here.</p>
          <Link to="/post-food" className="btn btn-primary btn-sm">
            Post food
          </Link>
        </div>
      ) : (
        <div className={`sum-body${loading ? ' is-loading' : ''}`}>
          <div className="sum-kpis">
            <StatTile
              label="Food posts"
              value={t.posts}
              detail={
                t.previous_posts === null
                  ? 'Since you joined'
                  : `${t.posts - t.previous_posts >= 0 ? '+' : ''}${t.posts - t.previous_posts} vs ${previousLabel}`
              }
            />
            <StatTile
              label="Items shared"
              value={t.shared}
              detail={`Average ${Math.round(t.shared / t.posts)} per post`}
            />
            <StatTile
              label="Collected"
              value={t.collected}
              suffix={t.shared > 0 ? `${Math.round((t.collected / t.shared) * 100)}%` : undefined}
              detail={
                [
                  t.not_collected.cancelled > 0 && `${t.not_collected.cancelled} cancelled`,
                  t.not_collected.expired > 0 && `${t.not_collected.expired} expired`,
                  t.not_collected.open > 0 && `${t.not_collected.open} still open`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Everything was collected'
              }
            />
            <StatTile
              label="People helped"
              value={t.people_helped}
              detail={t.rating !== null ? `Rated ${t.rating.toFixed(1)} by receivers (${t.review_count})` : 'No ratings yet'}
            />
          </div>

          <div className="sum-split">
            <section className="res-card">
              <div className="res-card-head">
                <h2>Items collected per month</h2>
              </div>
              <ColumnChart
                height={160}
                columns={monthColumns(stats.monthly, (n) => plural(n, 'item'))}
                table={{
                  caption: 'Items collected per month',
                  headers: ['Month', 'Items collected'],
                  rows: stats.monthly.map((m) => [monthName(m.month), m.value]),
                }}
              />
            </section>
            <section className="res-card">
              <div className="res-card-head">
                <h2>Items collected by category</h2>
              </div>
              {stats.by_category.length === 0 ? (
                <p className="res-muted-inline">Nothing collected yet in this period.</p>
              ) : (
                <BarList
                  rows={stats.by_category.map((c) => ({ label: c.name, value: c.value }))}
                  describe={(n) => plural(n, 'item')}
                  caption="Items collected by category"
                />
              )}
            </section>
          </div>

          <section className="res-card mfp-table-card">
            <div className="res-card-head mfp-card-pad">
              <h2>Recently finished posts</h2>
              <Link to="/my/posts?tab=completed" className="sum-more">
                All posts
              </Link>
            </div>
            {stats.recent.length === 0 ? (
              <p className="mfp-none">None of the posts in this period has finished yet.</p>
            ) : (
              <div className="mfp-table-wrap">
                <table className="mfp-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Food</th>
                      <th className="num">Shared</th>
                      <th className="num">Collected</th>
                      <th className="num">Receivers</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recent.map((post) => (
                      <tr key={post.food_post_id}>
                        <td>{new Date(post.closed_at).toLocaleDateString([], { day: '2-digit', month: 'short' })}</td>
                        <td>
                          <Link to={`/my/posts/${post.food_post_id}`} className="mfp-food sum-link">
                            <VegMark isVeg={post.is_vegetarian} />
                            {post.title}
                          </Link>
                        </td>
                        <td className="num">
                          {post.shared} {post.quantity_unit}
                        </td>
                        <td className="num">{post.collected}</td>
                        <td className="num">{post.receivers}</td>
                        <td>
                          <StatusBadge status={post.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="sum-note">
            Counts cover the posts you created in this period. "Items" adds up each post's own unit (portions, boxes,
            kg…).
          </p>
        </div>
      )}
    </div>
  );
}
