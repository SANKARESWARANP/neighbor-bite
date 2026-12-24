import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { Select } from '../../../shared/common-components/Select/Select';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { getApiError } from '../../../shared/utils/api/errors';
import { cancelReservationAsProvider } from '../api/food.api';
import type { ProviderCancelReason } from '../types/food.types';
import { PROVIDER_CANCEL_REASONS } from '../utils/providerCancelReasons';
// Same text styles as the receiver's cancel dialog.
import '../../reservations/components/CancelReservationModal.scss';

const MESSAGE_MAX = 500;

interface ProviderCancelModalProps {
  reservationId: number;
  receiverName: string;
  /** e.g. "2 portions" */
  amount: string;
  /** False once the post is closed: then nothing goes back to available. */
  postOpen: boolean;
  onClose: () => void;
  onCancelled: () => void;
}

export function ProviderCancelModal({
  reservationId,
  receiverName,
  amount,
  postOpen,
  onClose,
  onCancelled,
}: ProviderCancelModalProps) {
  const [reason, setReason] = useState<ProviderCancelReason | ''>('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (!reason) {
      setError('Choose a reason.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await cancelReservationAsProvider(reservationId, reason, message.trim() || null);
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
      title={`Cancel ${receiverName}'s reservation?`}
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
        <p>
          {postOpen ? (
            <>
              The <b>{amount}</b> will go back to available, and their pickup code stops working right away.
            </>
          ) : (
            <>Their pickup code stops working right away.</>
          )}
        </p>
        <Select
          label="Reason"
          required
          value={reason}
          onChange={(event) => {
            setReason(event.target.value as ProviderCancelReason);
            setError(null);
          }}
          options={[{ value: '', label: 'Choose a reason' }, ...PROVIDER_CANCEL_REASONS]}
        />
        <Textarea
          label="Message to receiver (optional)"
          placeholder="Sorry, …"
          rows={3}
          maxLength={MESSAGE_MAX}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          hint={`${message.length}/${MESSAGE_MAX}`}
        />
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
