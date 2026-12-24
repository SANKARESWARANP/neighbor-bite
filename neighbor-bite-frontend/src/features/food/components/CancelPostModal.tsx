import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Checkbox } from '../../../shared/common-components/Checkbox/Checkbox';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { Select } from '../../../shared/common-components/Select/Select';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { getApiError } from '../../../shared/utils/api/errors';
import { cancelFoodPost } from '../api/food.api';
import type { PostCancelReason } from '../types/food.types';
import { POST_CANCEL_REASONS } from '../utils/providerCancelReasons';
// Same text styles as the cancel-reservation dialogs.
import '../../reservations/components/CancelReservationModal.scss';
import './CancelPostModal.scss';

const MESSAGE_MAX = 500;

export interface CancelPostTarget {
  food_post_id: number;
  title: string;
  quantity_unit: string;
  quantities: { total: number; reserved: number; collected: number };
  /** Active reservations that will be cancelled with the post. */
  pending_pickups: number;
}

interface CancelPostModalProps {
  post: CancelPostTarget;
  /** The people holding those reservations, when known (the details page has them). */
  receiverNames?: string[];
  onClose: () => void;
  onCancelled: (result: { cancelled_reservations: number; released_quantity: number }) => void;
}

function nameList(names: string[]) {
  if (names.length <= 1) return names.join('');
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`;
}

export function CancelPostModal({ post, receiverNames, onClose, onCancelled }: CancelPostModalProps) {
  const [reason, setReason] = useState<PostCancelReason | ''>('');
  const [message, setMessage] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = post.pending_pickups;
  const unit = post.quantity_unit;
  const uniqueNames = [...new Set(receiverNames ?? [])];

  async function cancel() {
    if (!reason) {
      setError('Choose a reason.');
      return;
    }
    if (active > 0 && !understood) {
      setError('Tick the box to confirm that every active reservation will be cancelled.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onCancelled(await cancelFoodPost(post.food_post_id, reason, message.trim() || null));
    } catch (err) {
      setSaving(false);
      setError(getApiError(err, 'Could not cancel the post. Please try again.').message);
    }
  }

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant="danger"
      title="Cancel this food post?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Keep post
          </Button>
          <Button variant="danger" onClick={cancel} isLoading={saving}>
            {active > 0 ? `Cancel post & notify ${active}` : 'Cancel post'}
          </Button>
        </>
      }
    >
      <div className="cancel-res">
        <p className="cancel-res-sub">
          {post.title} · {post.quantities.total} {unit}
        </p>
        <Alert variant="danger">
          <div>
            <b>This can't be undone.</b>
            <ul className="cancel-post-list">
              {active > 0 && (
                <li>
                  {active} active reservation{active === 1 ? '' : 's'} ({post.quantities.reserved} {unit}) will be
                  cancelled automatically
                </li>
              )}
              {active > 0 && (
                <li>
                  {uniqueNames.length > 0 ? `${nameList(uniqueNames)} will be notified` : 'They will be notified'}
                </li>
              )}
              <li>No new reservations will be accepted</li>
              <li>
                {post.quantities.collected > 0
                  ? `Collected ${unit} (${post.quantities.collected}) and history are kept`
                  : 'The post and its history are kept'}
              </li>
            </ul>
          </div>
        </Alert>
        <Select
          label="Reason"
          required
          value={reason}
          onChange={(event) => {
            setReason(event.target.value as PostCancelReason);
            setError(null);
          }}
          options={[{ value: '', label: 'Choose a reason' }, ...POST_CANCEL_REASONS]}
        />
        {active > 0 && (
          <Textarea
            label="Message to receivers (optional)"
            placeholder="Sorry, the food got spoiled due to a power cut."
            rows={3}
            maxLength={MESSAGE_MAX}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            hint={`${message.length}/${MESSAGE_MAX}`}
          />
        )}
        {active > 0 && (
          <Checkbox
            label="I understand that every active reservation will be cancelled."
            checked={understood}
            onChange={(event) => {
              setUnderstood(event.target.checked);
              setError(null);
            }}
          />
        )}
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
