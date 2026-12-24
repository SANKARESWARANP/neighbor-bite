import { Link } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { ColumnChart } from '../../../shared/common-components/Charts/ColumnChart';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { Icon } from '../../../shared/icons/Icon';
import { getCollectionStats } from '../api/summary.api';
import { SummaryHeader } from '../components/SummaryHeader';
import { StatTile } from '../components/StatTile';
import type { CollectionStats } from '../types/summary.types';
import { useStats } from '../utils/useStats';
import { monthColumns, monthName, plural } from '../utils/periods';
import '../../reservations/pages/Reservations.scss';
import './Summary.scss';

// /app/summary/collections: what the viewer has reserved and collected, for reservations made in the period.
export default function CollectionSummaryPage() {
  const { period, setPeriod, stats, loading, error, retry } = useStats(getCollectionStats);
  const t = stats?.totals;

  return (
    <div className="res-page sum-page">
      <SummaryHeader
        title="My collection summary"
        crumb="Collection summary"
        subtitle="Food you've reserved and collected"
        period={period}
        onPeriod={setPeriod}
      />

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
      ) : t.reservations === 0 ? (
        <div className="res-empty">
          <div className="res-empty-icon">
            <Icon name="ticket" size="lg" />
          </div>
          <h3>No reservations in this period</h3>
          <p>Food you reserve and pick up shows up here.</p>
          <Link to="/feed" className="btn btn-primary btn-sm">
            Find food
          </Link>
        </div>
      ) : (
        <div className={`sum-body${loading ? ' is-loading' : ''}`}>
          <div className="sum-kpis">
            <StatTile
              label="Reservations made"
              value={t.reservations}
              detail={t.active > 0 ? `${t.active} still active` : 'None active right now'}
            />
            <StatTile label="Collected" value={t.collected} detail={`${plural(t.collected_units, 'item')} in total`} />
            <StatTile label="Cancelled" value={cancelledTotal(t)} detail={cancelledDetail(t)} />
            <StatTile
              label="Pickup reliability"
              value={t.reliability ?? 0}
              suffix={t.reliability === null ? undefined : '%'}
              detail={
                t.reliability === null
                  ? 'Shows after your first pickup'
                  : t.missed > 0
                    ? `${plural(t.missed, 'missed pickup')} (expired)`
                    : 'No missed pickups'
              }
            />
          </div>

          <div className="sum-split">
            <section className="res-card">
              <div className="res-card-head">
                <h2>Pickups per month</h2>
              </div>
              <ColumnChart
                height={160}
                columns={monthColumns(stats.monthly, (n) => plural(n, 'pickup'))}
                table={{
                  caption: 'Pickups per month',
                  headers: ['Month', 'Pickups'],
                  rows: stats.monthly.map((m) => [monthName(m.month), m.value]),
                }}
              />
            </section>

            <section className="res-card sum-flush">
              <div className="res-card-head sum-pad">
                <h2>Recent reservations</h2>
                <Link to="/my/reservations?tab=completed" className="sum-more">
                  All reservations
                </Link>
              </div>
              {stats.recent.length === 0 ? (
                <p className="res-muted-inline sum-pad">None finished yet in this period.</p>
              ) : (
                <div className="sum-rows">
                  {stats.recent.map((r) => (
                    <RecentRow key={r.reservation_id} item={r} />
                  ))}
                </div>
              )}
            </section>
          </div>
          <p className="sum-note">
            Reliability is collected ÷ (collected + missed). Cancelling before the deadline doesn't count against it.
          </p>
        </div>
      )}
    </div>
  );
}

type Totals = CollectionStats['totals'];

function cancelledTotal(t: Totals) {
  return t.cancelled.by_you + t.cancelled.by_provider + t.cancelled.with_post + t.cancelled.by_team;
}

function cancelledDetail(t: Totals) {
  const parts = [
    t.cancelled.by_you > 0 && `${t.cancelled.by_you} by you`,
    t.cancelled.by_provider > 0 && `${t.cancelled.by_provider} by provider`,
    t.cancelled.with_post > 0 && `${t.cancelled.with_post} with the post`,
    t.cancelled.by_team > 0 && `${t.cancelled.by_team} by NeighborBite`,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'None';
}

function RecentRow({ item }: { item: CollectionStats['recent'][number] }) {
  const tone = item.status === 'COMPLETED' ? 'done' : item.status === 'EXPIRED' ? 'muted' : 'bad';
  const when = new Date(item.at).toLocaleString([], {
    day: '2-digit',
    month: 'short',
    ...(item.status === 'COMPLETED' ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
  return (
    <Link to={`/my/reservations/${item.reservation_id}`} className="res-row">
      <span className={`res-row-icon ${tone}`}>
        <Icon name={tone === 'done' ? 'check' : tone === 'muted' ? 'clock' : 'x'} size="sm" />
      </span>
      <span className="res-row-text">
        <b>
          {item.title} · {item.quantity} {item.quantity_unit}
        </b>
        <small>
          {item.provider} · {when}
          {item.verified_method && ` · ${item.verified_method}`}
        </small>
      </span>
      <StatusBadge status={item.status} />
    </Link>
  );
}
