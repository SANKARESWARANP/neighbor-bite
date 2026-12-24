import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { timeLeft } from '../../food/utils/time';
import { getReservation } from '../api/reservation.api';
import { CancelReservationModal } from '../components/CancelReservationModal';
import { PickupCodeCard } from '../components/PickupCodeCard';
import type { ReservationDetails } from '../types/reservation.types';
import { mapsUrl, outcomeText, reservationRef, shortDate } from '../utils/reservationText';
import './Reservations.scss';

// /my/reservations/:id. Keyed by id so another reservation starts fresh.
export default function ReservationDetailsPage() {
  const { id } = useParams();
  const reservationId = /^\d+$/.test(id ?? '') ? Number(id) : null;
  return reservationId ? <DetailsView key={reservationId} reservationId={reservationId} /> : <Missing />;
}

function Missing() {
  return (
    <div className="res-empty">
      <div className="res-empty-icon">
        <Icon name="ticket" size="lg" />
      </div>
      <h3>Reservation not found</h3>
      <p>It may belong to another account, or the link is wrong.</p>
      <Link to="/my/reservations" className="btn btn-primary btn-sm">
        Back to my reservations
      </Link>
    </div>
  );
}

interface LoadState {
  version: number;
  reservation?: ReservationDetails;
  error?: string;
  notFound?: boolean;
}

function DetailsView({ reservationId }: { reservationId: number }) {
  const navigate = useNavigate();
  // Set by the Food details page right after reserving.
  const justReserved = Boolean((useLocation().state as { justReserved?: boolean } | null)?.justReserved);

  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getReservation(reservationId)
      .then((answer) => {
        if (cancelled) return;
        setLoaded({ version, reservation: answer });
        setNow(Date.now());
      })
      .catch((error) => {
        if (cancelled) return;
        const info = getApiError(error, 'Could not load this reservation.');
        setLoaded((current) => ({
          version,
          reservation: current?.reservation,
          notFound: info.status === 404,
          error: info.message,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [reservationId, version]);

  // While the receiver waits at the pickup, check every 15 seconds (only when
  // the tab is visible) so the page shows "Pickup complete!" once the provider
  // verifies the code. Also checks when the tab comes back into view.
  const waitingForPickup = loaded?.reservation?.status === 'ACTIVE' && loaded.reservation.viewer.is_receiver;
  useEffect(() => {
    if (!waitingForPickup) return;
    const check = () => {
      if (document.visibilityState === 'visible') setVersion((v) => v + 1);
    };
    const timer = setInterval(check, 15_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [waitingForPickup]);

  const reservation = loaded?.reservation;
  if (loaded?.notFound && !reservation) return <Missing />;
  if (!reservation) {
    return loaded?.error ? (
      <Alert variant="danger">
        <div className="res-alert-row">
          <span>{loaded.error}</span>
          <Button size="sm" variant="outline" onClick={() => setVersion((v) => v + 1)}>
            Try again
          </Button>
        </div>
      </Alert>
    ) : (
      <div className="res-page">
        <div className="res-skeleton tall" />
      </div>
    );
  }

  const { food, provider, pickup, viewer } = reservation;
  const active = reservation.status === 'ACTIVE';
  const left = active ? timeLeft(new Date(reservation.expires_at), now) : null;
  const directions = mapsUrl(pickup);
  const amount = `${reservation.quantity} ${food.quantity_unit}`;
  const ref = reservationRef(reservation.reservation_id);

  return (
    <div className="res-page">
      <nav className="res-crumbs" aria-label="Breadcrumb">
        <Link to={viewer.is_receiver ? '/my/reservations' : '/my/verify'}>
          {viewer.is_receiver ? 'My reservations' : 'Verify pickup'}
        </Link>
        <Icon name="right" size="sm" />
        <span className="res-mono current">{ref}</span>
      </nav>

      <div className="res-head">
        <div>
          <div className="res-title-row">
            <h1>
              {food.title} · {amount}
            </h1>
            <StatusBadge status={reservation.status} />
          </div>
          <p>
            {viewer.is_provider && reservation.receiver
              ? `Reserved by ${reservation.receiver.display_name} · ${shortDate(reservation.created_at)}`
              : `${provider.display_name} · reserved ${shortDate(reservation.created_at)}`}
          </p>
        </div>
        {left && (
          <span className="res-countdown big">
            <Icon name="clock" size="sm" />
            Collect within {left.replace(' left', '')}
          </span>
        )}
      </div>

      {justReserved && active && (
        <Alert variant="ok" className="res-gap">
          <b>Reservation confirmed.</b> Show your pickup code when you arrive.
        </Alert>
      )}
      {reservation.status === 'COMPLETED' && viewer.is_receiver && (
        <Alert variant="ok" className="res-gap">
          <b>Pickup complete!</b> Enjoy your meal. Please check the food before eating it.{' '}
          <span className="res-muted-inline">({outcomeText(reservation)})</span>{' '}
          <Link to="/reviews" className="res-link">
            Rate {provider.display_name}
          </Link>
        </Alert>
      )}
      {!active && !(reservation.status === 'COMPLETED' && viewer.is_receiver) && (
        <Alert variant={reservation.status === 'COMPLETED' ? 'ok' : 'info'} className="res-gap">
          {outcomeText(reservation)}
        </Alert>
      )}

      <div className="res-layout">
        <div className="res-main">
          {viewer.can_show_code && (
            <PickupCodeCard reservationId={reservation.reservation_id} hadCode={reservation.has_pickup_code} />
          )}

          <section className="res-card">
            <div className="res-card-head">
              <h2>
                <Icon name="pin" className="res-green" />
                Pickup location
              </h2>
              {pickup.exact && <span className="res-tag green">Exact address</span>}
            </div>
            <div className="res-address">
              {pickup.exact ? (
                <div>
                  <b>{pickup.label || provider.display_name}</b>
                  <p>
                    {pickup.address_line}
                    {pickup.city ? `, ${pickup.city}` : ''}
                  </p>
                </div>
              ) : (
                <div>
                  <b>{pickup.city ? `Around ${pickup.city}` : 'Pickup area'}</b>
                  <p>The exact address is only shown while a reservation is active.</p>
                </div>
              )}
              {directions && (
                <a href={directions} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                  <Icon name="pin" size="sm" />
                  Get directions
                </a>
              )}
            </div>
          </section>
        </div>

        <aside className="res-side">
          <section className="res-card">
            <h3 className="res-side-title">Status</h3>
            <ol className="res-timeline">
              <li className="done">
                <b>Reserved</b>
                <small>
                  {shortDate(reservation.created_at)} · {amount}
                </small>
              </li>
              {reservation.status === 'ACTIVE' && (
                <>
                  <li className="now">
                    <b>Waiting for pickup</b>
                    <small>Collect before {shortDate(reservation.expires_at)}</small>
                  </li>
                  <li>
                    <b>Collected</b>
                    <small>The provider checks your pickup code</small>
                  </li>
                </>
              )}
              {reservation.status === 'COMPLETED' && (
                <li className="done">
                  <b>Collected</b>
                  <small>{outcomeText(reservation).replace('Collected ', '')}</small>
                </li>
              )}
              {reservation.status.startsWith('CANCELLED') && (
                <li className="bad">
                  <b>Cancelled</b>
                  <small>{outcomeText(reservation)}</small>
                </li>
              )}
              {reservation.status === 'EXPIRED' && (
                <li className="bad">
                  <b>Not collected</b>
                  <small>Deadline passed {shortDate(reservation.expires_at)}</small>
                </li>
              )}
            </ol>
          </section>

          <section className="res-card">
            <h3 className="res-side-title">Summary</h3>
            <div className="res-summary-food">
              <span className="res-thumb small">
                {food.cover_image_url ? <img src={fileUrl(food.cover_image_url)} alt="" /> : <Icon name="image" size="sm" />}
              </span>
              <Link to={`/food/${food.food_post_id}`} className="res-link">
                <VegMark isVeg={food.is_vegetarian} />
                {food.title}
              </Link>
            </div>
            <dl className="res-kv">
              <dt>Quantity</dt>
              <dd>{amount}</dd>
              {food.category && (
                <>
                  <dt>Category</dt>
                  <dd>{food.category.name}</dd>
                </>
              )}
              <dt>Allergens</dt>
              <dd className={food.allergens.length ? 'warn' : ''}>
                {food.allergens.length ? food.allergens.map((a) => a.name).join(', ') : 'None listed'}
              </dd>
              <dt>Reservation ID</dt>
              <dd className="res-mono">{ref}</dd>
            </dl>
          </section>

          <section className="res-card">
            <div className="res-provider">
              <Avatar name={provider.display_name} src={provider.avatar_url} />
              <div>
                <b>{provider.display_name}</b>
                <small>
                  {provider.rating !== null
                    ? `★ ${provider.rating} · ${provider.review_count} review${provider.review_count === 1 ? '' : 's'}`
                    : 'No reviews yet'}
                </small>
              </div>
            </div>
            {reservation.status !== 'ACTIVE' && (
              <Link to={`/report?reservation=${reservation.reservation_id}`} className="res-report-link">
                <Icon name="flag" size="sm" />
                {viewer.is_provider ? 'Report this receiver' : 'Report a problem with this food'}
              </Link>
            )}
          </section>

          {viewer.is_provider && active && (
            <Link to="/my/verify" className="btn btn-primary btn-block">
              <Icon name="scan" />
              Verify this pickup
            </Link>
          )}

          {viewer.can_cancel && (
            <Button variant="danger-outline" fullWidth onClick={() => setCancelling(true)}>
              Cancel reservation
            </Button>
          )}
        </aside>
      </div>

      {cancelling && (
        <CancelReservationModal
          reservationId={reservation.reservation_id}
          subtitle={`${food.title} · ${amount} · ${provider.display_name}`}
          amount={amount}
          onClose={() => setCancelling(false)}
          onCancelled={() => navigate('/my/reservations?tab=cancelled', { replace: true })}
        />
      )}
    </div>
  );
}
