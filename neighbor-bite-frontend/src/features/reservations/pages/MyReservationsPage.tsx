import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { timeLeft } from '../../food/utils/time';
import { getMyReservations } from '../api/reservation.api';
import { CancelReservationModal } from '../components/CancelReservationModal';
import type { ReservationList, ReservationSummary, ReservationTab } from '../types/reservation.types';
import { mapsUrl, outcomeText, reservationRef, shortDate } from '../utils/reservationText';
import './Reservations.scss';

const TABS: { value: ReservationTab; label: string; empty: string }[] = [
  { value: 'active', label: 'Active', empty: "You haven't reserved any food right now." },
  { value: 'completed', label: 'Completed', empty: 'Food you collect will show up here.' },
  { value: 'cancelled', label: 'Cancelled', empty: 'No cancelled reservations.' },
  { value: 'expired', label: 'Expired', empty: 'No missed pickups. Nice!' },
];

function isTab(value: string | null): value is ReservationTab {
  return TABS.some((tab) => tab.value === value);
}

interface LoadState {
  key: string;
  list?: ReservationList;
  error?: string;
}

export default function MyReservationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: ReservationTab = isTab(tabParam) ? tabParam : 'active';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const [reloads, setReloads] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [cancelling, setCancelling] = useState<ReservationSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const key = `${tab}:${page}:${reloads}`;
  const loading = loaded?.key !== key;
  const list = loaded?.list;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const requestKey = `${tab}:${page}:${reloads}`;
    getMyReservations(tab, page)
      .then((answer) => {
        if (cancelled) return;
        setLoaded({ key: requestKey, list: answer });
        setNow(Date.now());
      })
      .catch((error) => {
        if (!cancelled) {
          setLoaded({ key: requestKey, error: getApiError(error, 'Could not load your reservations.').message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, page, reloads]);

  function goTo(nextTab: ReservationTab, nextPage = 1) {
    const params: Record<string, string> = {};
    if (nextTab !== 'active') params.tab = nextTab;
    if (nextPage > 1) params.page = String(nextPage);
    setSearchParams(params);
    setNotice(null);
  }

  // While a tab loads, keep the old list only if it is the same tab.
  const items = list && list.tab === tab ? list.items : null;
  const emptyText = TABS.find((t) => t.value === tab)!.empty;

  return (
    <div className="res-page">
      <div className="res-head">
        <div>
          <h1>My reservations</h1>
          <p>Food you've reserved. Show your pickup code to the provider when you collect it.</p>
        </div>
        <div className="res-actions">
          <Link to="/app/summary/collections" className="btn btn-ghost btn-sm">
            Collection summary
          </Link>
          <Link to="/feed" className="btn btn-outline btn-sm">
            <Icon name="search" size="sm" />
            Find more food
          </Link>
        </div>
      </div>

      <div className="res-tabs" role="tablist">
        {TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={tab === option.value}
            className={tab === option.value ? 'on' : ''}
            onClick={() => goTo(option.value)}
          >
            {option.label}
            {list && <span className="res-tab-count">{list.counts[option.value]}</span>}
          </button>
        ))}
      </div>

      {notice && (
        <Alert variant="ok" className="res-gap">
          {notice}
        </Alert>
      )}

      {loaded?.error && !loading && (
        <Alert variant="danger" className="res-gap">
          <div className="res-alert-row">
            <span>{loaded.error}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {!items && loading ? (
        <div className="res-list">
          {[0, 1].map((i) => (
            <div key={i} className="res-skeleton" />
          ))}
        </div>
      ) : items && items.length === 0 ? (
        <div className="res-empty">
          <div className="res-empty-icon">
            <Icon name="ticket" size="lg" />
          </div>
          <h3>{emptyText}</h3>
          {tab === 'active' && (
            <Link to="/feed" className="btn btn-primary btn-sm">
              Find food near you
            </Link>
          )}
        </div>
      ) : items ? (
        <>
          <div className={`res-list${loading ? ' is-loading' : ''}`}>
            {tab === 'active'
              ? items.map((item) => (
                  <ActiveCard key={item.reservation_id} item={item} now={now} onCancel={() => setCancelling(item)} />
                ))
              : (
                  <div className="res-card res-rows">
                    {items.map((item) => (
                      <PastRow key={item.reservation_id} item={item} />
                    ))}
                  </div>
                )}
          </div>

          {list && list.total_pages > 1 && (
            <div className="res-pager">
              <span>
                Page {list.page} of {list.total_pages}
              </span>
              <div>
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => goTo(tab, page - 1)}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={page >= list.total_pages} onClick={() => goTo(tab, page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      ) : null}

      {cancelling && (
        <CancelReservationModal
          reservationId={cancelling.reservation_id}
          subtitle={`${cancelling.food.title} · ${cancelling.provider.display_name}`}
          amount={`${cancelling.quantity} ${cancelling.food.quantity_unit}`}
          onClose={() => setCancelling(null)}
          onCancelled={() => {
            setNotice(
              `Reservation cancelled. ${cancelling.quantity} ${cancelling.food.quantity_unit} went back to the provider.`,
            );
            setCancelling(null);
            setReloads((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

function Thumb({ item }: { item: ReservationSummary }) {
  return (
    <span className="res-thumb">
      {item.food.cover_image_url ? <img src={fileUrl(item.food.cover_image_url)} alt="" /> : <Icon name="image" />}
    </span>
  );
}

function ActiveCard({ item, now, onCancel }: { item: ReservationSummary; now: number; onCancel: () => void }) {
  const href = `/my/reservations/${item.reservation_id}`;
  const left = timeLeft(new Date(item.expires_at), now);
  const directions = mapsUrl(item.pickup);

  return (
    <article className="res-card res-active">
      <Link to={href} className="res-active-img" tabIndex={-1} aria-hidden="true">
        <Thumb item={item} />
      </Link>
      <div className="res-active-body">
        <div className="res-row-between">
          <h3 className="res-title">
            <VegMark isVeg={item.food.is_vegetarian} />
            <Link to={href}>
              {item.food.title} · {item.quantity} {item.food.quantity_unit}
            </Link>
          </h3>
          <StatusBadge status={item.status} />
        </div>
        <div className="res-meta">
          <span>{item.provider.display_name}</span>
          {item.pickup.city && <span>{item.pickup.city}</span>}
          <span>Reserved {shortDate(item.created_at)}</span>
          <span className="res-mono">{reservationRef(item.reservation_id)}</span>
        </div>
        <div className="res-row-between">
          <span className="res-deadline">
            Collect before <b>{shortDate(item.expires_at)}</b>
          </span>
          {left && (
            <span className="res-countdown">
              <Icon name="clock" size="sm" />
              {left}
            </span>
          )}
        </div>
        <div className="res-actions">
          <Link to={href} className="btn btn-primary btn-sm">
            <Icon name="qr" size="sm" />
            Show pickup code
          </Link>
          {directions && (
            <a href={directions} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
              <Icon name="pin" size="sm" />
              Directions
            </a>
          )}
          <Button variant="danger-outline" size="sm" className="res-push" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </article>
  );
}

function PastRow({ item }: { item: ReservationSummary }) {
  const tone = item.status === 'COMPLETED' ? 'done' : item.status === 'EXPIRED' ? 'muted' : 'bad';
  return (
    <Link to={`/my/reservations/${item.reservation_id}`} className="res-row">
      <span className={`res-row-icon ${tone}`}>
        <Icon name={tone === 'done' ? 'check' : tone === 'muted' ? 'clock' : 'x'} size="sm" />
      </span>
      <span className="res-row-text">
        <b>
          {item.food.title} · {item.quantity} {item.food.quantity_unit}
        </b>
        <small>
          {item.provider.display_name} · {outcomeText(item)}
        </small>
      </span>
      <StatusBadge status={item.status} />
    </Link>
  );
}
