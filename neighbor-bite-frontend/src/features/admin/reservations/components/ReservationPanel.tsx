import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Modal } from '../../../../shared/common-components/Modal/Modal';
import { Select } from '../../../../shared/common-components/Select/Select';
import { StatusBadge } from '../../../../shared/common-components/StatusBadge/StatusBadge';
import { Textarea } from '../../../../shared/common-components/Textarea/Textarea';
import { VegMark } from '../../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { reservationRef } from '../../../reservations/utils/reservationText';
import { reportCategoryLabel } from '../../foods/utils/labels';
import { dateTime } from '../../users/utils/labels';
import { cancelAdminReservation, getAdminReservation } from '../api/adminReservations.api';
import type { AdminCancelReason, AdminReservationDetail, ReservationPerson } from '../types/adminReservations.types';
import { CANCEL_REASONS, historyText } from '../utils/labels';

const NOTE_MAX = 200;
const REPORT_TABS: Record<string, string> = { OPEN: 'open', UNDER_REVIEW: 'in_review' };

interface ReservationPanelProps {
  reservationId: number;
  /** After something changed: a message for the page (null when it wasn't this admin), which reloads the list */
  onChanged: (message: string | null) => void;
  onClose: () => void;
}

export function ReservationPanel({ reservationId, onChanged, onClose }: ReservationPanelProps) {
  const [reservation, setReservation] = useState<AdminReservationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let current = true;
    getAdminReservation(reservationId)
      .then((data) => {
        if (!current) return;
        setReservation(data);
        setError(null);
      })
      .catch((err) => {
        if (current) setError(getApiError(err, 'Could not load this reservation.').message);
      });
    return () => {
      current = false;
    };
  }, [reservationId, reloads]);

  function changed(message: string | null) {
    setReloads((n) => n + 1);
    onChanged(message);
  }

  return (
    <aside className="res-card au-panel" aria-label="Reservation details">
      <div className="au-panel-head">
        <div className="au-panel-title">
          <h2 className="res-mono">{reservationRef(reservationId)}</h2>
          {reservation && (
            <div className="au-panel-badges">
              <StatusBadge status={reservation.status} />
            </div>
          )}
        </div>
        <button type="button" className="au-close" onClick={onClose} aria-label="Close details">
          <Icon name="x" size="sm" />
        </button>
      </div>

      {error && <Alert variant="danger">{error}</Alert>}
      {!reservation ? (
        !error && <div className="res-skeleton" aria-busy="true" />
      ) : (
        <div className="au-panel-body">
          <dl className="res-kv au-kv">
            <dt>Food</dt>
            <dd>
              <Link to={`/admin/food-posts?post=${reservation.food.food_post_id}`} className="res-link">
                {reservation.food.title}
              </Link>
              {reservation.food.moderation && (
                <span className={`af-mod ${reservation.food.moderation.toLowerCase()}`}>
                  {reservation.food.moderation === 'HIDDEN' ? 'Hidden' : 'Removed'}
                </span>
              )}
            </dd>
            <dt>Type</dt>
            <dd>
              <VegMark isVeg={reservation.food.is_vegetarian} showLabel />
            </dd>
            <dt>Quantity</dt>
            <dd>
              {reservation.quantity} {reservation.food.quantity_unit}
            </dd>
            <dt>Receiver</dt>
            <dd>
              <Person person={reservation.receiver} />
            </dd>
            <dt>Provider</dt>
            <dd>
              <Person person={reservation.provider} />
            </dd>
            <dt>Reserved</dt>
            <dd>{dateTime(reservation.created_at)}</dd>
            <dt>Deadline</dt>
            <dd>{dateTime(reservation.expires_at)}</dd>
            {reservation.verified_at && (
              <>
                <dt>Collected</dt>
                <dd>
                  {dateTime(reservation.verified_at)}
                  {reservation.verified_method && ` · ${reservation.verified_method}`}
                </dd>
              </>
            )}
          </dl>

          {reservation.can_cancel && (
            <div className="au-actions">
              <Button variant="danger" onClick={() => setCancelling(true)} icon={<Icon name="x" size="sm" />}>
                Cancel reservation
              </Button>
            </div>
          )}

          {reservation.reports.length > 0 && (
            <div className="au-history">
              <h3>Reports ({reservation.reports.length})</h3>
              <ul>
                {reservation.reports.map((report) => (
                  <li key={report.report_id}>
                    <span>
                      <Link
                        to={`/admin/reports?tab=${REPORT_TABS[report.status] ?? 'resolved'}&report=${report.report_id}`}
                        className="res-link"
                      >
                        {reportCategoryLabel(report.category)}
                      </Link>
                      {report.priority === 'URGENT' && <span className="af-urgent">Urgent</span>}
                    </span>
                    <small>
                      {dateTime(report.created_at)} · {report.status.replace(/_/g, ' ').toLowerCase()}
                    </small>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="au-history">
            <h3>History</h3>
            <ul>
              {reservation.history.map((entry, index) => {
                const { title, detail } = historyText(entry);
                return (
                  <li key={index}>
                    <span>{title}</span>
                    {detail && <span className="au-muted">{detail}</span>}
                    <small>{dateTime(entry.at)}</small>
                  </li>
                );
              })}
              <li>
                <span>{reservation.receiver.display_name} reserved it</span>
                <small>{dateTime(reservation.created_at)}</small>
              </li>
            </ul>
          </div>
        </div>
      )}

      {reservation && cancelling && (
        <CancelDialog
          reservation={reservation}
          onClose={() => setCancelling(false)}
          onDone={() => {
            setCancelling(false);
            changed(`${reservationRef(reservationId)} was cancelled. The receiver and the provider have been told.`);
          }}
          onOutdated={() => changed(null)}
        />
      )}
    </aside>
  );
}

/** A deleted account has no page to open. */
function Person({ person }: { person: ReservationPerson }) {
  if (person.status === 'DELETED') return <>{person.display_name}</>;
  return (
    <>
      <Link to={`/admin/users?user=${person.user_id}`} className="res-link">
        {person.display_name}
      </Link>
      {person.status !== 'ACTIVE' && (
        <>
          {' '}
          <StatusBadge status={person.status} />
        </>
      )}
    </>
  );
}

interface CancelDialogProps {
  reservation: AdminReservationDetail;
  onClose: () => void;
  onDone: () => void;
  /** It was collected, cancelled or expired in the meantime */
  onOutdated: () => void;
}

function CancelDialog({ reservation, onClose, onDone, onOutdated }: CancelDialogProps) {
  const [reason, setReason] = useState<AdminCancelReason | ''>('');
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outdated, setOutdated] = useState(false);

  const noteMissing = reason === 'OTHER' && !note.trim();

  async function confirm() {
    setChecked(true);
    if (!reason || noteMissing) return;
    setSaving(true);
    setError(null);
    try {
      await cancelAdminReservation(reservation.reservation_id, { reason, note: note.trim() || null });
      onDone();
    } catch (err) {
      const info = getApiError(err, 'Could not cancel this reservation.');
      setSaving(false);
      if (info.code === 'NOT_ACTIVE') {
        setOutdated(true);
        setError('This reservation has just been collected, cancelled or expired, so there is nothing left to cancel.');
        onOutdated();
      } else {
        setError(info.message);
      }
    }
  }

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant="danger"
      title={`Cancel ${reservationRef(reservation.reservation_id)}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {outdated ? 'Close' : 'Keep it'}
          </Button>
          {!outdated && (
            <Button variant="danger" onClick={confirm} isLoading={saving}>
              Cancel reservation
            </Button>
          )}
        </>
      }
    >
      <div className="au-dialog">
        <p>
          <b>
            {reservation.quantity} {reservation.food.quantity_unit} of {reservation.food.title}
          </b>{' '}
          for {reservation.receiver.display_name}
        </p>
        <ul>
          <li>This can't be undone.</li>
          <li>The pickup code stops working, and the food goes back to the post if it's still open.</li>
          <li>The receiver is told why. The provider is only told that it was cancelled.</li>
          <li>
            If the food itself is the problem,{' '}
            <Link to={`/admin/food-posts?post=${reservation.food.food_post_id}`} className="res-link">
              remove the post
            </Link>{' '}
            instead.
          </li>
        </ul>
        <Select
          label="Reason"
          required
          value={reason}
          onChange={(event) => setReason(event.target.value as AdminCancelReason)}
          options={[{ value: '', label: 'Choose a reason' }, ...CANCEL_REASONS]}
          error={checked && !reason ? 'Choose a reason.' : undefined}
        />
        <Textarea
          label={reason === 'OTHER' ? 'Internal note' : 'Internal note (optional)'}
          required={reason === 'OTHER'}
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          error={checked && noteMissing ? 'Write what happened.' : undefined}
        />
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
