import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Checkbox } from '../../../shared/common-components/Checkbox/Checkbox';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { Stepper } from '../../../shared/common-components/Stepper/Stepper';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { reserveFood } from '../api/food.api';
import { CancelReservationModal } from '../../reservations/components/CancelReservationModal';
import type { FoodDetails } from '../types/food.types';
import { dayAndTime } from '../utils/time';
import './ReservePanel.scss';

interface ReservePanelProps {
  food: FoodDetails;
  now: number;
  /** Reload the post (quantities, reservation, exact address) after a change */
  onChanged: () => void;
}

// Why the button is disabled, when it is.
function blockedReason(food: FoodDetails, now: number) {
  if (food.viewer.is_owner) return null;
  if (['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(food.status)) return 'No longer available';
  if (new Date(food.available_until).getTime() <= now) return 'Collection time is over';
  if (food.available_quantity === 0 || food.status === 'FULLY_RESERVED') return 'Fully reserved';
  if (!food.viewer.can_reserve) return 'Not available to reserve';
  return null;
}

export function ReservePanel({ food, now, onChanged }: ReservePanelProps) {
  const [wanted, setWanted] = useState(1);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const navigate = useNavigate();

  const max = food.available_quantity;
  // If stock dropped below what was picked, use what is left.
  const quantity = Math.max(1, Math.min(wanted, max));
  const reservation = food.viewer.my_reservation?.status === 'ACTIVE' ? food.viewer.my_reservation : null;
  const reason = blockedReason(food, now);
  const until = new Date(food.available_until);

  if (food.viewer.is_owner) {
    return (
      <Alert variant="info">
        This is your post. {food.reserved_quantity > 0
          ? `${food.reserved_quantity} ${food.quantity_unit} reserved so far.`
          : 'Nobody has reserved it yet.'}
      </Alert>
    );
  }

  if (reservation) {
    return (
      <div className="reserve-done">
        <div className="reserve-done-head">
          <span className="reserve-done-icon">
            <Icon name="check" />
          </span>
          <div>
            <b>
              You reserved {reservation.quantity} {food.quantity_unit}
            </b>
            <p>Collect before {dayAndTime(new Date(reservation.expires_at), now)}</p>
          </div>
        </div>
        {notice && <Alert variant="ok">{notice}</Alert>}
        <Link to={`/my/reservations/${reservation.reservation_id}`} className="btn btn-primary btn-block">
          <Icon name="qr" size="sm" />
          Show pickup code
        </Link>
        <p className="reserve-note">
          The exact pickup address is shown below. Please cancel if you can't make it, so someone else
          can have this food.
        </p>
        <Button variant="danger-outline" fullWidth onClick={() => setCancelling(true)}>
          Cancel reservation
        </Button>
        {cancelling && (
          <CancelReservationModal
            reservationId={reservation.reservation_id}
            subtitle={`${food.title} · ${food.provider.display_name}`}
            amount={`${reservation.quantity} ${food.quantity_unit}`}
            onClose={() => setCancelling(false)}
            onCancelled={() => {
              setCancelling(false);
              setNotice(null);
              onChanged();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="reserve-form">
      {notice && <Alert variant="info">{notice}</Alert>}
      {reason ? (
        <Button size="lg" fullWidth disabled>
          {reason}
        </Button>
      ) : (
        <>
          <div className="reserve-field">
            <label>How many {food.quantity_unit} do you need?</label>
            <div className="reserve-stepper">
              <Stepper value={quantity} onChange={setWanted} min={1} max={max} />
              <span>
                Up to <b>{max} {food.quantity_unit}</b> available
              </span>
            </div>
          </div>
          <Button size="lg" fullWidth icon={<Icon name="check" size="sm" />} onClick={() => setConfirming(true)}>
            Request food
          </Button>
          <p className="reserve-note center">Reserved instantly. Collect before {dayAndTime(until, now)}.</p>
        </>
      )}

      {confirming && (
        <ConfirmModal
          food={food}
          quantity={quantity}
          now={now}
          onClose={() => setConfirming(false)}
          onReserved={(reservationId) => {
            setConfirming(false);
            if (reservationId) {
              // Straight to the reservation, where the pickup code is.
              navigate(`/my/reservations/${reservationId}`, { state: { justReserved: true } });
            } else {
              onChanged();
            }
          }}
          onStockChanged={(left, message) => {
            setConfirming(false);
            setWanted(Math.max(1, left));
            setNotice(message);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

interface ConfirmModalProps {
  food: FoodDetails;
  quantity: number;
  now: number;
  onClose: () => void;
  /** The new reservation id (null if it already existed) */
  onReserved: (reservationId: number | null) => void;
  /** Someone else reserved first: tell the user and refresh the stock */
  onStockChanged: (left: number, message: string) => void;
}

function ConfirmModal({ food, quantity, now, onClose, onReserved, onStockChanged }: ConfirmModalProps) {
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per confirmation: a double click or a retry can't reserve twice.
  const key = useRef<string | null>(null);

  const allergens = food.allergens.map((allergen) => allergen.name.toLowerCase()).join(', ');

  async function confirm() {
    if (!agreed) {
      setError('Please confirm you will check the food first.');
      return;
    }
    key.current ??= crypto.randomUUID();
    setSaving(true);
    setError(null);
    try {
      const result = await reserveFood(food.food_post_id, quantity, key.current);
      onReserved(result.reservation.reservation_id);
    } catch (err) {
      const info = getApiError(err, 'Could not reserve this food. Please try again.');
      setSaving(false);
      if (info.code === 'NOT_ENOUGH_LEFT' || info.code === 'NOT_AVAILABLE' || info.code === 'EXPIRED') {
        const left = Number((info.data as { available_quantity?: number } | undefined)?.available_quantity ?? 0);
        onStockChanged(left, info.message);
        return;
      }
      if (info.code === 'ALREADY_RESERVED') {
        onReserved(null);
        return;
      }
      setError(info.message);
    }
  }

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title="Confirm your reservation"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Back
          </Button>
          <Button onClick={confirm} isLoading={saving}>
            Confirm reservation
          </Button>
        </>
      }
    >
      <div className="reserve-modal">
        <dl className="reserve-kv">
          <dt>Food</dt>
          <dd>{food.title}</dd>
          <dt>Quantity</dt>
          <dd>
            {quantity} {food.quantity_unit}
          </dd>
          <dt>Collect before</dt>
          <dd>{dayAndTime(new Date(food.available_until), now, true)}</dd>
          <dt>Pickup area</dt>
          <dd>{food.pickup.city ?? 'Shown after you reserve'}</dd>
        </dl>
        <Checkbox
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          label={
            allergens
              ? `I'll check the food before eating it, and I've noted the allergens: ${allergens}.`
              : "I'll check the food before eating it."
          }
        />
        <Alert variant="info">If you can't make it, please cancel so someone else can reserve this food.</Alert>
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}

