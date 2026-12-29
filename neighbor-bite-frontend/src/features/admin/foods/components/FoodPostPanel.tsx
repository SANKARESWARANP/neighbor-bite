import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Checkbox } from '../../../../shared/common-components/Checkbox/Checkbox';
import { Modal } from '../../../../shared/common-components/Modal/Modal';
import { Select } from '../../../../shared/common-components/Select/Select';
import { StatusBadge } from '../../../../shared/common-components/StatusBadge/StatusBadge';
import { Textarea } from '../../../../shared/common-components/Textarea/Textarea';
import { VegMark } from '../../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../../shared/icons/Icon';
import { fileUrl } from '../../../../shared/utils/api/client';
import { getApiError } from '../../../../shared/utils/api/errors';
import { reservationRef } from '../../../reservations/utils/reservationText';
import { dateTime, shortDate } from '../../users/utils/labels';
import { getAdminFood, hideAdminFood, removeAdminFood, unhideAdminFood } from '../api/adminFoods.api';
import type { AdminFoodDetail, RemoveReason } from '../types/adminFoods.types';
import { historyTitle, REMOVE_REASONS, removeReasonLabel, reportCategoryLabel } from '../utils/labels';

const REASON_MAX = 255;
const NOTE_MAX = 200;

interface FoodPostPanelProps {
  postId: number;
  /** After an action: a message for the page, which reloads the list */
  onChanged: (message: string) => void;
  onClose: () => void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

/** "UNSAFE_ILLNESS: two people sick" → reason label + note. Hide reasons are free text. */
function moderationText(post: AdminFoodDetail) {
  if (!post.moderation_reason) return null;
  if (post.moderation === 'HIDDEN') return post.moderation_reason;
  const [code, ...rest] = post.moderation_reason.split(': ');
  return `${removeReasonLabel(code)}${rest.length ? ` · ${rest.join(': ')}` : ''}`;
}

// The right-hand panel on /admin/food-posts: one post's details and the actions.
export function FoodPostPanel({ postId, onChanged, onClose }: FoodPostPanelProps) {
  const [post, setPost] = useState<AdminFoodDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [dialog, setDialog] = useState<'hide' | 'unhide' | 'remove' | null>(null);

  useEffect(() => {
    let live = true;
    getAdminFood(postId)
      .then((answer) => {
        if (!live) return;
        setPost(answer);
        setError(null);
      })
      .catch((err) => {
        if (live) setError(getApiError(err, 'Could not load this food post.').message);
      });
    return () => {
      live = false;
    };
  }, [postId, reloads]);

  function done(message: string) {
    setDialog(null);
    setReloads((n) => n + 1);
    onChanged(message);
  }

  return (
    <aside className="res-card au-panel" aria-label="Food post details">
      <div className="au-panel-head">
        <div className="au-panel-title">
          <h2>
            {post ? post.title : 'Food post'} <span className="au-id">#{postId}</span>
          </h2>
          {post && (
            <div className="au-panel-badges">
              <StatusBadge status={post.status} />
              {post.moderation && <span className={`af-mod ${post.moderation.toLowerCase()}`}>{post.moderation === 'HIDDEN' ? 'Hidden' : 'Removed'}</span>}
            </div>
          )}
        </div>
        <button type="button" className="au-close" onClick={onClose} aria-label="Close details">
          <Icon name="x" size="sm" />
        </button>
      </div>

      {error && <Alert variant="danger">{error}</Alert>}
      {!post ? (
        !error && <div className="res-skeleton" aria-busy="true" />
      ) : (
        <div className="au-panel-body">
          {post.flags.length > 0 && (
            <Alert variant="warn">
              <b>Automatic flag:</b>
              <ul className="au-flags">
                {post.flags.map((flag) => (
                  <li key={flag.code}>{flag.text}</li>
                ))}
              </ul>
            </Alert>
          )}

          {post.moderation && (
            <Alert variant={post.moderation === 'REMOVED' ? 'danger' : 'info'}>
              <b>
                {post.moderation === 'HIDDEN' ? 'Hidden from Find food' : 'Removed by an admin'}
                {post.moderated_at && ` · ${shortDate(post.moderated_at)}`}
              </b>
              {moderationText(post) && <div className="au-susp">{moderationText(post)}</div>}
            </Alert>
          )}

          {post.images.length > 0 && (
            <div className="af-photos">
              {post.images.slice(0, 4).map((src) => (
                <img key={src} src={fileUrl(src)} alt="" loading="lazy" />
              ))}
            </div>
          )}

          <dl className="res-kv au-kv">
            <dt>Provider</dt>
            <dd>
              <Link to={`/admin/users?user=${post.provider.user_id}`} className="res-link">
                {post.provider.display_name}
              </Link>
              {post.provider.status !== 'ACTIVE' && (
                <>
                  {' '}
                  <StatusBadge status={post.provider.status} />
                </>
              )}
            </dd>
            <dt>Category</dt>
            <dd>
              {post.category?.name ?? 'None'}
              {post.category?.max_shelf_life_hours && <span className="au-hint">Limit {post.category.max_shelf_life_hours} h after preparation</span>}
            </dd>
            <dt>Type</dt>
            <dd>
              <VegMark isVeg={post.is_vegetarian} showLabel />
            </dd>
            <dt>Quantity</dt>
            <dd>
              {post.quantities.available} of {post.quantities.total} {post.quantity_unit} left
              <span className="au-hint">
                {post.quantities.reserved} reserved · {post.quantities.collected} collected
              </span>
            </dd>
            <dt>Prepared</dt>
            <dd>{post.prepared_at ? dateTime(post.prepared_at) : 'Not given'}</dd>
            <dt>Deadline</dt>
            <dd>{dateTime(post.available_until)}</dd>
            <dt>Posted</dt>
            <dd>{dateTime(post.created_at)}</dd>
            <dt>Pickup</dt>
            <dd>{post.pickup ? `${post.pickup.address_line}, ${post.pickup.city}` : 'None'}</dd>
            <dt>Allergens</dt>
            <dd>{post.allergens.length ? post.allergens.join(', ') : 'None declared'}</dd>
          </dl>

          <Link to={`/food/${post.food_post_id}`} className="res-link af-public" target="_blank" rel="noreferrer">
            Open the public page
          </Link>

          {(post.can_hide || post.can_unhide || post.can_remove) && (
            <div className="au-actions">
              {post.can_hide && (
                <Button variant="outline" onClick={() => setDialog('hide')} icon={<Icon name="eye-off" size="sm" />}>
                  Hide
                </Button>
              )}
              {post.can_unhide && (
                <Button variant="outline" onClick={() => setDialog('unhide')} icon={<Icon name="eye" size="sm" />}>
                  Unhide
                </Button>
              )}
              {post.can_remove && (
                <Button variant="danger" onClick={() => setDialog('remove')} icon={<Icon name="alert" size="sm" />}>
                  Remove
                </Button>
              )}
            </div>
          )}

          <div className="au-history">
            <h3 className="af-section-head">
              Reports ({post.reports.length})
              {post.reports.length > 0 && (
                <Link to={`/admin/reports?post=${post.food_post_id}`} className="res-link">
                  Open in Reports
                </Link>
              )}
            </h3>
            {post.reports.length === 0 ? (
              <p className="au-muted af-gap">No reports about this post.</p>
            ) : (
              <ul>
                {post.reports.map((report) => (
                  <li key={report.report_id}>
                    <span>
                      <Link to={`/admin/reports?post=${post.food_post_id}&tab=${report.status === 'OPEN' ? 'open' : report.status === 'UNDER_REVIEW' ? 'in_review' : 'resolved'}&report=${report.report_id}`} className="res-link">
                        {reportCategoryLabel(report.category)}
                      </Link>
                      {report.priority === 'URGENT' && <span className="af-urgent">Urgent</span>}
                    </span>
                    <small>
                      {report.reporter} · {dateTime(report.created_at)} · {report.status.replace(/_/g, ' ').toLowerCase()}
                    </small>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="au-history">
            <h3>Reservations ({post.reservations.length})</h3>
            {post.reservations.length === 0 ? (
              <p className="au-muted af-gap">Nobody has reserved this yet.</p>
            ) : (
              <ul>
                {post.reservations.map((r) => (
                  <li key={r.reservation_id} className="af-res">
                    <span>
                      {r.receiver ? (
                        <Link to={`/admin/users?user=${r.receiver.user_id}`} className="res-link">
                          {r.receiver.display_name}
                        </Link>
                      ) : (
                        'Deleted user'
                      )}{' '}
                      · {r.quantity} {post.quantity_unit}
                    </span>
                    <StatusBadge status={r.status} />
                    <small>
                      <Link to={`/admin/reservations?reservation=${r.reservation_id}`} className="res-link">
                        {reservationRef(r.reservation_id)}
                      </Link>{' '}
                      · {dateTime(r.verified_at ?? r.created_at)}
                    </small>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {post.history.length > 0 && (
            <div className="au-history">
              <h3>History</h3>
              <ul>
                {post.history.map((entry, index) => (
                  <li key={index}>
                    <span>{historyTitle(entry)}</span>
                    <small>{dateTime(entry.at)}</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {post && dialog === 'hide' && <HideDialog post={post} onClose={() => setDialog(null)} onDone={done} />}
      {post && dialog === 'unhide' && <UnhideDialog post={post} onClose={() => setDialog(null)} onDone={done} />}
      {post && dialog === 'remove' && <RemoveDialog post={post} onClose={() => setDialog(null)} onDone={done} />}
    </aside>
  );
}

interface DialogProps {
  post: AdminFoodDetail;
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

function HideDialog({ post, onClose, onDone }: DialogProps) {
  const { saving, error, run } = useSaving();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);

  const confirm = () => {
    if (!reason.trim()) {
      setMissing(true);
      return;
    }
    return run(async () => {
      await hideAdminFood(post.food_post_id, reason.trim());
      onDone(`${post.title} is hidden from Find food.`);
    }, 'Could not hide this post.');
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title={`Hide ${post.title}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={confirm} isLoading={saving}>
            Hide post
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        <ul>
          <li>It leaves Find food and the map, and nobody new can reserve it.</li>
          {post.impact.active_reservations > 0 && (
            <li>{plural(post.impact.active_reservations, 'reservation')} already made still stand.</li>
          )}
          <li>The provider is told it's under review. You can unhide it at any time.</li>
        </ul>
        <Textarea
          label="Reason (internal)"
          required
          rows={2}
          maxLength={REASON_MAX}
          placeholder="e.g. Photo doesn't match the category; checking with the provider"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setMissing(false);
          }}
          error={missing ? 'Write a reason.' : undefined}
        />
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}

function UnhideDialog({ post, onClose, onDone }: DialogProps) {
  const { saving, error, run } = useSaving();
  const confirm = () =>
    run(async () => {
      await unhideAdminFood(post.food_post_id);
      onDone(`${post.title} is visible again.`);
    }, 'Could not unhide this post.');

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant="success"
      title={`Show ${post.title} again?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={confirm} isLoading={saving}>
            Unhide
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        <p>It goes back on Find food and the map, and people can reserve it again. The provider is told.</p>
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}

function RemoveDialog({ post, onClose, onDone }: DialogProps) {
  const { saving, error, run } = useSaving();
  const [reason, setReason] = useState<RemoveReason | ''>('');
  const [missing, setMissing] = useState(false);
  const [alertCollected, setAlertCollected] = useState(post.impact.collected_by > 0);
  const [suspend, setSuspend] = useState(false);
  const [note, setNote] = useState('');
  const canSuspend = !post.provider.is_admin && post.provider.status !== 'SUSPENDED';

  const confirm = () => {
    if (!reason) {
      setMissing(true);
      return;
    }
    return run(async () => {
      const result = await removeAdminFood(post.food_post_id, {
        reason,
        alert_collected: alertCollected && post.impact.collected_by > 0,
        suspend_provider: suspend && canSuspend,
        note: note.trim() || null,
      });
      const parts = [`${post.title} was removed.`];
      if (result.cancelled_reservations) parts.push(`${plural(result.cancelled_reservations, 'reservation')} cancelled.`);
      if (result.alerted) parts.push(`Safety alert sent to ${people(result.alerted)}.`);
      if (result.provider_suspended) parts.push(`${post.provider.display_name} is suspended.`);
      if (result.provider_note) parts.push(`Provider not suspended: ${result.provider_note}.`);
      onDone(parts.join(' '));
    }, 'Could not remove this post.');
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant="danger"
      title="Emergency removal"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} isLoading={saving}>
            Remove post
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        <p>
          <b>{post.title}</b> by {post.provider.display_name}. This can't be undone.
        </p>
        <ul>
          {post.impact.is_open && <li>The post is cancelled and leaves Find food at once.</li>}
          {post.impact.active_reservations > 0 && (
            <li>
              {plural(post.impact.active_reservations, 'active reservation')} {post.impact.active_reservations === 1 ? 'is' : 'are'} cancelled,
              and those people are told not to go.
            </li>
          )}
          <li>The provider is told the post was removed and why.</li>
        </ul>
        <Select
          label="Reason"
          required
          value={reason}
          onChange={(event) => {
            setReason(event.target.value as RemoveReason);
            setMissing(false);
          }}
          options={[{ value: '', label: 'Choose a reason' }, ...REMOVE_REASONS]}
          error={missing ? 'Choose a reason.' : undefined}
        />
        {post.impact.collected_by > 0 ? (
          <Checkbox
            checked={alertCollected}
            onChange={(event) => setAlertCollected(event.target.checked)}
            label={`Send a safety alert to the ${people(post.impact.collected_by)} who already collected it (notification and email)`}
          />
        ) : (
          <p className="au-muted">Nobody has collected food from this post, so there's nobody to alert.</p>
        )}
        {canSuspend ? (
          <Checkbox
            checked={suspend}
            onChange={(event) => setSuspend(event.target.checked)}
            label={`Also suspend ${post.provider.display_name} until an admin reactivates them (cancels their other open posts)`}
          />
        ) : (
          <p className="au-muted">
            {post.provider.is_admin ? "The provider is an admin, so they can't be suspended here." : 'The provider is already suspended.'}
          </p>
        )}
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
