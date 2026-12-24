import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { getApiError } from '../../../shared/utils/api/errors';
import { cancelReservation } from '../api/reservation.api';
import type { CancelReason } from '../types/reservation.types';
import { savePickupCode } from '../utils/pickupCodeCache';
import './CancelReservationModal.scss';

const REASONS: { value: CancelReason; label: string }[] = [
  { value: 'CANT_MAKE_IT', label: "I can't get there in time" },
  { value: 'FOUND_ELSEWHERE', label: 'I found food elsewhere' },
  { value: 'BY_MISTAKE', label: 'I reserved by mistake' },
  { value: 'OTHER', label: 'Other' },
];

interface CancelReservationModalProps {
  reservationId: number;
  /** e.g. "Veg biryani · 2 packets · Priya" */
  subtitle: string;
  /** e.g. "2 packets" */
  amount: string;
  onClose: () => void;
  onCancelled: () => void;
}

export function CancelReservationModal({
  reservationId,
  subtitle,
  amount,
  onClose,
  onCancelled,
}: CancelReservationModalProps) {
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setSaving(true);
    setError(null);
    try {
      await cancelReservation(reservationId, reason);
      savePickupCode(reservationId, null);
      onCancelled();
    } catch (err) {
      setSaving(false);
      setError(getApiError(err, 'Could not cancel the reservation. Please try again.').message);
    }
  }

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant="danger"
      title="Cancel your reservation?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Keep reservation
          </Button>
          <Button variant="danger" onClick={cancel} isLoading={saving}>
            Cancel reservation
          </Button>
        </>
      }
    >
      <div className="cancel-res">
        <p className="cancel-res-sub">{subtitle}</p>
        <p>
          The <b>{amount}</b> will be released right away so someone else can reserve them. Your pickup
          code stops working.
        </p>
        <fieldset className="cancel-res-reasons">
          <legend>
            Why are you cancelling? <span>(optional)</span>
          </legend>
          {REASONS.map((option) => (
            <label key={option.value}>
              <input
                type="radio"
                name="cancel-reason"
                checked={reason === option.value}
                onChange={() => setReason(option.value)}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        <Alert variant="warn">Cancelling early is fine. Not turning up without cancelling lets a neighbour down.</Alert>
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
