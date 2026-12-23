import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { QuantityBar } from '../../../shared/common-components/QuantityBar/QuantityBar';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { getReservation } from '../../reservations/api/reservation.api';
import type { ReservationDetails } from '../../reservations/types/reservation.types';
import { reservationRef, shortDate } from '../../reservations/utils/reservationText';
import './Collections.scss';

// /my/verify/success?r=<reservation id> (U20). Loads the reservation again,
// so the page still works after a refresh.
export default function PickupVerifiedPage() {
  const [params] = useSearchParams();
  const raw = params.get('r') ?? '';
  const reservationId = /^\d+$/.test(raw) ? Number(raw) : null;
  return reservationId ? <Verified key={reservationId} reservationId={reservationId} /> : <NothingToShow />;
}

function NothingToShow({ text = 'There is no verified pickup to show here.' }: { text?: string }) {
  return (
    <div className="col-empty-page">
      <div className="col-empty-icon">
        <Icon name="scan" size="lg" />
      </div>
      <h3>{text}</h3>
      <Link to="/my/verify" className="btn btn-primary btn-sm">
        Verify a pickup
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

function Verified({ reservationId }: { reservationId: number }) {
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);

  useEffect(() => {
    let cancelled = false;
    getReservation(reservationId)
      .then((reservation) => !cancelled && setLoaded({ version, reservation }))
      .catch((error) => {
        if (cancelled) return;
        const info = getApiError(error, 'Could not load this pickup.');
        setLoaded({ version, error: info.message, notFound: info.status === 404 });
      });
    return () => {
      cancelled = true;
    };
  }, [reservationId, version]);

  if (!loaded) return <div className="col-skeleton tall" />;
  if (loaded.notFound) return <NothingToShow />;
  if (!loaded.reservation) {
    return (
      <Alert variant="danger">
        <div className="col-alert-row">
          <span>{loaded.error}</span>
          <Button size="sm" variant="outline" onClick={() => setVersion((v) => v + 1)}>
            Try again
          </Button>
        </div>
      </Alert>
    );
  }

  const reservation = loaded.reservation;
  if (!reservation.viewer.is_provider) return <NothingToShow />;
  if (reservation.status !== 'COMPLETED') {
    return <NothingToShow text="This pickup hasn't been verified yet." />;
  }

  const { food } = reservation;
  const receiverName = reservation.receiver?.display_name ?? 'The receiver';
  const amount = `${reservation.quantity} ${food.quantity_unit}`;
  const allCollected = food.quantities.available === 0 && food.quantities.reserved === 0;

  return (
    <div className="col-page">
      <section className="col-card col-done">
        <div className="col-big-check">
          <Icon name="check" size="lg" />
        </div>
        <div>
          <h1>Pickup verified</h1>
          <p>
            {receiverName} collected {amount} of {food.title}.
          </p>
        </div>

        <dl className="col-kv">
          <dt>Reservation</dt>
          <dd className="col-mono">{reservationRef(reservation.reservation_id)}</dd>
          <dt>Food</dt>
          <dd>{food.title}</dd>
          <dt>Quantity collected</dt>
          <dd>{amount}</dd>
          <dt>Receiver</dt>
          <dd>{receiverName}</dd>
          <dt>Verification method</dt>
          <dd>
            <span className="col-tag green">{reservation.verified_method ?? '—'}</span>
          </dd>
          <dt>Verified at</dt>
          <dd>{reservation.verified_at ? shortDate(reservation.verified_at) : '—'}</dd>
        </dl>

        <div className="col-done-qty">
          <div className="col-label">Updated post quantity</div>
          <QuantityBar
            total={food.quantities.total}
            available={food.quantities.available}
            reserved={food.quantities.reserved}
            collected={food.quantities.collected}
            unit={food.quantity_unit}
            showSummary
          />
        </div>

        {allCollected && (
          <Alert variant="ok" className="col-done-note">
            Everything from this post has been collected, so the post is now complete.
          </Alert>
        )}

        <div className="col-done-actions">
          <Link to="/my/verify" className="btn btn-primary">
            <Icon name="scan" />
            Verify another
          </Link>
          <Link to={`/food/${food.food_post_id}`} className="btn btn-outline">
            Back to post
          </Link>
        </div>
      </section>
    </div>
  );
}
