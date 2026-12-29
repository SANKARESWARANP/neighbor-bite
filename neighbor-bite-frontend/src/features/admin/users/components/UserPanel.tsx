import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Modal } from '../../../../shared/common-components/Modal/Modal';
import { Select } from '../../../../shared/common-components/Select/Select';
import { StatusBadge } from '../../../../shared/common-components/StatusBadge/StatusBadge';
import { Textarea } from '../../../../shared/common-components/Textarea/Textarea';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import {
  getAdminUser,
  getAdminUserContact,
  reactivateAdminUser,
  suspendAdminUser,
  warnAdminUser,
} from '../api/adminUsers.api';
import type { AdminUserDetail, SuspensionReason } from '../types/adminUsers.types';
import { dateTime, historyTitle, reasonLabel, shortDate, SUSPENSION_REASONS } from '../utils/labels';

const NOTE_MAX = 1000;
type Duration = 7 | 30 | null;
const DURATIONS: { value: Duration; label: string }[] = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: null, label: 'Permanent' },
];

interface UserPanelProps {
  userId: number;
  /** After an action: a message for the page, which reloads the list */
  onChanged: (message: string) => void;
  onClose: () => void;
}

// The right-hand panel on /admin/users: one user's details and the actions.
export function UserPanel({ userId, onChanged, onClose }: UserPanelProps) {
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  const [contact, setContact] = useState<{ email: string; phone: string | null } | null>(null);
  const [contactLoading, setContactLoading] = useState(false);

  // Suspend form
  const [reason, setReason] = useState<SuspensionReason | ''>('');
  const [days, setDays] = useState<Duration>(30);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'suspend' | 'reactivate' | 'warn' | null>(null);

  useEffect(() => {
    let live = true;
    getAdminUser(userId)
      .then((answer) => {
        if (!live) return;
        setUser(answer);
        setError(null);
      })
      .catch((err) => {
        if (live) setError(getApiError(err, 'Could not load this user.').message);
      });
    return () => {
      live = false;
    };
  }, [userId, reloads]);

  async function showContact() {
    setContactLoading(true);
    try {
      setContact(await getAdminUserContact(userId));
    } catch (err) {
      setError(getApiError(err, 'Could not load the contact details.').message);
    } finally {
      setContactLoading(false);
    }
  }

  function done(message: string) {
    setDialog(null);
    setReason('');
    setNote('');
    setReloads((n) => n + 1);
    onChanged(message);
  }

  function askSuspend() {
    if (!reason) {
      setFormError('Choose a reason.');
      return;
    }
    setFormError(null);
    setDialog('suspend');
  }

  return (
    <aside className="res-card au-panel" aria-label="User details">
      <div className="au-panel-head">
        {user ? (
          <>
            <Avatar name={user.display_name} src={user.avatar_url} />
            <div className="au-panel-title">
              <h2>
                {user.display_name} <span className="au-id">#{user.user_id}</span>
              </h2>
              <div className="au-panel-badges">
                <StatusBadge status={user.status === 'ACTIVE' ? 'ACTIVE_USER' : user.status} />
                {user.role === 'ADMIN' && <span className="au-role">Admin</span>}
              </div>
            </div>
          </>
        ) : (
          <div className="au-panel-title">
            <h2>User #{userId}</h2>
          </div>
        )}
        <button type="button" className="au-close" onClick={onClose} aria-label="Close details">
          <Icon name="x" size="sm" />
        </button>
      </div>

      {error && <Alert variant="danger">{error}</Alert>}
      {!user ? (
        !error && <div className="res-skeleton" aria-busy="true" />
      ) : (
        <div className="au-panel-body">
          {user.flags.length > 0 && (
            <Alert variant="warn">
              <b>Automatic flag:</b>
              <ul className="au-flags">
                {user.flags.map((flag) => (
                  <li key={flag.code}>{flag.text}</li>
                ))}
              </ul>
            </Alert>
          )}

          {user.suspension && (
            <Alert variant="danger">
              <b>Suspended {user.suspension.until ? `until ${shortDate(user.suspension.until)}` : 'permanently'}</b>
              <div className="au-susp">
                {reasonLabel(user.suspension.reason)}
                {user.suspension.by && ` · by ${user.suspension.by}`}
                {user.suspension.since && ` · ${shortDate(user.suspension.since)}`}
              </div>
              {user.suspension.note && <div className="au-susp">Note: {user.suspension.note}</div>}
            </Alert>
          )}

          <dl className="res-kv au-kv">
            <dt>Email</dt>
            <dd>
              {contact?.email ?? user.email}{' '}
              <span className={user.email_verified ? 'au-ok' : 'au-warn'}>
                {user.email_verified ? 'Verified' : 'Not verified'}
              </span>
            </dd>
            <dt>Mobile</dt>
            <dd>
              {(contact ? contact.phone : user.phone) ?? 'None'}{' '}
              {user.phone && (
                <span className={user.phone_verified ? 'au-ok' : 'au-warn'}>
                  {user.phone_verified ? 'Verified' : 'Not verified'}
                </span>
              )}
            </dd>
            {!contact && (
              <>
                <dt />
                <dd>
                  <button type="button" className="res-link" onClick={showContact} disabled={contactLoading}>
                    {contactLoading ? 'Loading…' : 'Show full contact details'}
                  </button>
                  <small className="au-hint">Recorded in the audit log</small>
                </dd>
              </>
            )}
            <dt>Joined</dt>
            <dd>{shortDate(user.created_at)}</dd>
            <dt>Last login</dt>
            <dd>{user.last_login_at ? dateTime(user.last_login_at) : 'Never'}</dd>
            <dt>Food posts</dt>
            <dd>
              {user.stats.posts}
              {user.stats.open_posts > 0 && ` (${user.stats.open_posts} open)`}
            </dd>
            <dt>Pickups</dt>
            <dd>
              {user.stats.pickups}
              {user.stats.active_reservations > 0 && ` (${user.stats.active_reservations} reserved now)`}
              <span className="au-hint">
                <Link to={`/admin/reservations?q=USR-${user.user_id}`} className="res-link">
                  See reservations
                </Link>
              </span>
            </dd>
            <dt>No-shows</dt>
            <dd className={user.stats.no_shows > 0 ? 'warn' : ''}>{user.stats.no_shows}</dd>
            <dt>Reliability</dt>
            <dd className={user.stats.reliability !== null && user.stats.reliability < 50 ? 'warn' : ''}>
              {user.stats.reliability === null ? 'No pickups yet' : `${user.stats.reliability}%`}
            </dd>
            <dt>Rating</dt>
            <dd>
              {user.stats.rating === null
                ? 'No reviews'
                : `${user.stats.rating} ★ (${user.stats.review_count} review${user.stats.review_count === 1 ? '' : 's'})`}
            </dd>
            <dt>Reports against</dt>
            <dd className={user.stats.reports > 0 ? 'warn' : ''}>{user.stats.reports}</dd>
          </dl>

          {!user.can_moderate ? (
            <p className="au-muted">Admin accounts can't be suspended or warned here.</p>
          ) : user.status === 'SUSPENDED' ? (
            <div className="au-actions">
              <Button variant="primary" onClick={() => setDialog('reactivate')} icon={<Icon name="check-c" size="sm" />}>
                Reactivate account
              </Button>
            </div>
          ) : (
            <div className="au-form">
              <h3>Suspend account</h3>
              <Select
                label="Reason"
                required
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value as SuspensionReason);
                  setFormError(null);
                }}
                options={[{ value: '', label: 'Choose a reason' }, ...SUSPENSION_REASONS]}
              />
              <div className="au-field">
                <span className="au-label">Duration</span>
                <div className="res-seg" role="radiogroup" aria-label="Duration">
                  {DURATIONS.map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      role="radio"
                      aria-checked={days === d.value}
                      className={days === d.value ? 'on' : ''}
                      onClick={() => setDays(d.value)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea
                label="Internal note (optional)"
                placeholder="Only admins see this"
                rows={2}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <p className="au-muted">
                Suspending logs them out everywhere
                {user.stats.active_reservations + user.stats.open_posts > 0 && (
                  <>
                    {' '}
                    and cancels{' '}
                    {[
                      user.stats.active_reservations > 0 &&
                        `their ${user.stats.active_reservations} active reservation${user.stats.active_reservations === 1 ? '' : 's'}`,
                      user.stats.open_posts > 0 &&
                        `${user.stats.open_posts} open food post${user.stats.open_posts === 1 ? '' : 's'}`,
                    ]
                      .filter(Boolean)
                      .join(' and ')}
                    . The people affected are notified
                  </>
                )}
                .
              </p>
              {formError && <Alert variant="danger">{formError}</Alert>}
              <div className="au-actions">
                <Button variant="outline" onClick={() => setDialog('warn')}>
                  Send warning
                </Button>
                <Button variant="danger" onClick={askSuspend} icon={<Icon name="lock" size="sm" />}>
                  Suspend
                </Button>
              </div>
            </div>
          )}

          {user.history.length > 0 && (
            <div className="au-history">
              <h3>Admin history</h3>
              <ul>
                {user.history.map((entry, index) => (
                  <li key={index}>
                    <span>{historyTitle(entry)}</span>
                    <small>{dateTime(entry.at)}</small>
                    {entry.action === 'USER_WARNED' && typeof entry.details?.message === 'string' && (
                      <q>{entry.details.message}</q>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {user && dialog === 'suspend' && reason && (
        <SuspendDialog
          user={user}
          reason={reason}
          days={days}
          note={note.trim() || null}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {user && dialog === 'reactivate' && <ReactivateDialog user={user} onClose={() => setDialog(null)} onDone={done} />}
      {user && dialog === 'warn' && <WarnDialog user={user} onClose={() => setDialog(null)} onDone={done} />}
    </aside>
  );
}

interface DialogProps {
  user: AdminUserDetail;
  onClose: () => void;
  onDone: (message: string) => void;
}

function useSaving() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>, fallback: string) {
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setSaving(false);
      setError(getApiError(err, fallback).message);
    }
  }
  return { saving, error, run };
}

function SuspendDialog({
  user,
  reason,
  days,
  note,
  onClose,
  onDone,
}: DialogProps & { reason: SuspensionReason; days: Duration; note: string | null }) {
  const { saving, error, run } = useSaving();
  const span = days === null ? 'permanently' : `for ${days} days`;

  const confirm = () =>
    run(async () => {
      const result = await suspendAdminUser(user.user_id, { reason, days, note });
      const cancelled = [
        result.cancelled_reservations > 0 && `${result.cancelled_reservations} reservation${result.cancelled_reservations === 1 ? '' : 's'}`,
        result.cancelled_posts > 0 && `${result.cancelled_posts} food post${result.cancelled_posts === 1 ? '' : 's'}`,
      ].filter(Boolean);
      onDone(
        `${user.display_name} is suspended ${result.until ? `until ${shortDate(result.until)}` : 'permanently'}.` +
          (cancelled.length ? ` Cancelled ${cancelled.join(' and ')}; ${result.notified} people notified.` : ''),
      );
    }, 'Could not suspend this user.');

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant="danger"
      title={`Suspend ${user.display_name} ${span}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} isLoading={saving}>
            Suspend
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        <p>
          Reason: <b>{reasonLabel(reason)}</b>
        </p>
        <ul>
          <li>They're logged out everywhere and can't log in {days === null ? 'until an admin reactivates them' : `for ${days} days`}.</li>
          {user.stats.active_reservations > 0 && (
            <li>
              Their {user.stats.active_reservations} active reservation{user.stats.active_reservations === 1 ? ' is' : 's are'} cancelled, and
              the providers are told the food is available again.
            </li>
          )}
          {user.stats.open_posts > 0 && (
            <li>
              Their {user.stats.open_posts} open food post{user.stats.open_posts === 1 ? ' is' : 's are'} cancelled, and anyone who reserved
              is told not to go.
            </li>
          )}
          <li>They get an email with the reason. Your internal note isn't shared.</li>
        </ul>
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}

function ReactivateDialog({ user, onClose, onDone }: DialogProps) {
  const { saving, error, run } = useSaving();
  const [note, setNote] = useState('');
  const confirm = () =>
    run(async () => {
      await reactivateAdminUser(user.user_id, note.trim() || null);
      onDone(`${user.display_name} can log in again.`);
    }, 'Could not reactivate this user.');

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant="success"
      title={`Reactivate ${user.display_name}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={confirm} isLoading={saving}>
            Reactivate
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        <p>They can log in again straight away and get an email saying so. Cancelled reservations and posts stay cancelled.</p>
        <Textarea
          label="Internal note (optional)"
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}

function WarnDialog({ user, onClose, onDone }: DialogProps) {
  const { saving, error, run } = useSaving();
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [tooShort, setTooShort] = useState(false);

  const send = () => {
    if (message.trim().length < 10) {
      setTooShort(true);
      return;
    }
    return run(async () => {
      await warnAdminUser(user.user_id, message.trim(), note.trim() || null);
      onDone(`Warning sent to ${user.display_name}.`);
    }, 'Could not send the warning.');
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title={`Send a warning to ${user.display_name}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={send} isLoading={saving}>
            Send warning
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        <p>They get this as a notification and by email. Their account isn't restricted.</p>
        <Textarea
          label="Message to the user"
          required
          rows={4}
          maxLength={NOTE_MAX}
          placeholder="e.g. Several of your reservations expired without pickup. Please cancel in time if you can't collect."
          value={message}
          onChange={(event) => {
            setMessage(event.target.value);
            setTooShort(false);
          }}
          error={tooShort ? 'Write at least 10 characters.' : undefined}
          hint={`${message.length}/${NOTE_MAX}`}
        />
        <Textarea
          label="Internal note (optional)"
          rows={2}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
