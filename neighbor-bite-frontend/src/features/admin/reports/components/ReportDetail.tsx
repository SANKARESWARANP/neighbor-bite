import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../../shared/common-components/Avatar/Avatar';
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
import { Stars } from '../../../reviews/components/Stars';
import { tagLabel } from '../../../reviews/utils/tags';
import type { RemoveReason } from '../../foods/types/adminFoods.types';
import { REMOVE_REASONS } from '../../foods/utils/labels';
import type { SuspensionReason } from '../../users/types/adminUsers.types';
import { dateTime, shortDate, SUSPENSION_REASONS } from '../../users/utils/labels';
import { actOnAdminReport, getAdminReport, updateAdminReport, type ActionBody } from '../api/adminReports.api';
import type { AdminReportDetail, ReportAction } from '../types/adminReports.types';
import { EVENT_LABELS, PRIORITY_LABELS, RESOLUTION_LABELS } from '../utils/labels';

const NOTE_MAX = 1000;

interface ReportDetailProps {
  reportId: number;
  onChanged: (message: string) => void;
  onClose: () => void;
}

// The right-hand side of /admin/reports: one report and what to do about it.
export function ReportDetail({ reportId, onChanged, onClose }: ReportDetailProps) {
  const [report, setReport] = useState<AdminReportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<ReportAction | null>(null);

  useEffect(() => {
    let live = true;
    getAdminReport(reportId)
      .then((answer) => {
        if (!live) return;
        setReport(answer);
        setError(null);
      })
      .catch((err) => live && setError(getApiError(err, 'Could not load this report.').message));
    return () => {
      live = false;
    };
  }, [reportId, reloads]);

  async function patch(body: Parameters<typeof updateAdminReport>[1], message: string) {
    setBusy(true);
    setError(null);
    try {
      await updateAdminReport(reportId, body);
      if (body.note) setNote('');
      setReloads((n) => n + 1);
      onChanged(message);
    } catch (err) {
      setError(getApiError(err, 'Could not update this report.').message);
    } finally {
      setBusy(false);
    }
  }

  function closed(message: string) {
    setDialog(null);
    setNote('');
    setReloads((n) => n + 1);
    onChanged(message);
  }

  if (!report) {
    return (
      <aside className="res-card ar-detail" aria-label="Report">
        <div className="au-panel-head">
          <div className="au-panel-title">
            <h2>Report</h2>
          </div>
          <button type="button" className="au-close" onClick={onClose} aria-label="Close report">
            <Icon name="x" size="sm" />
          </button>
        </div>
        {error ? <Alert variant="danger">{error}</Alert> : <div className="res-skeleton tall" aria-busy="true" />}
      </aside>
    );
  }

  const live = report.status === 'OPEN' || report.status === 'UNDER_REVIEW';
  const a = report.actions;

  return (
    <aside className="res-card ar-detail" aria-label={`Report ${report.code}`}>
      <div className="ar-detail-head">
        <div className="ar-detail-title">
          <div className="ar-row">
            <span className={`ar-prio ${report.priority.toLowerCase()}`}>{PRIORITY_LABELS[report.priority]}</span>
            <span className="res-mono ar-code">{report.code}</span>
            {!live && <StatusBadge status={report.status} />}
          </div>
          <h2>
            {report.reason_label}
            {report.illness && ' · illness reported'}
          </h2>
          <small>
            Filed {dateTime(report.created_at)}
            {report.assigned_admin && ` · assigned to ${report.assigned_admin.display_name}`}
          </small>
        </div>
        <div className="ar-head-actions">
          {live && (
            <>
              <Select
                aria-label="Status"
                className="ar-status"
                value={report.status}
                disabled={busy}
                onChange={(event) =>
                  patch({ status: event.target.value as 'OPEN' | 'UNDER_REVIEW' }, event.target.value === 'UNDER_REVIEW' ? 'Moved to In review.' : 'Moved back to Open.')
                }
                options={[
                  { value: 'OPEN', label: 'Open' },
                  { value: 'UNDER_REVIEW', label: 'Under review' },
                ]}
              />
              {report.assigned_admin ? (
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => patch({ assign: null }, 'Unassigned.')}>
                  Unassign
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled={busy} onClick={() => patch({ assign: 'me' }, 'Assigned to you.')}>
                  Assign to me
                </Button>
              )}
            </>
          )}
          <button type="button" className="au-close" onClick={onClose} aria-label="Close report">
            <Icon name="x" size="sm" />
          </button>
        </div>
      </div>

      {error && <Alert variant="danger">{error}</Alert>}

      <div className="ar-body">
        <div className="ar-grid">
          <Target report={report} />
          {report.person && <Person report={report} />}
        </div>

        <section className="ar-block">
          <h3>
            Reporter's statement
            {report.reporter && (
              <small>
                {' '}
                · {report.reporter.display_name}
                {report.reservation && (
                  <>
                    {' · '}
                    <Link to={`/admin/reservations?reservation=${report.reservation.reservation_id}`} className="res-link">
                      {reservationRef(report.reservation.reservation_id)}
                    </Link>
                  </>
                )}
              </small>
            )}
          </h3>
          <blockquote className="ar-quote">{report.description}</blockquote>
        </section>

        {report.images.length > 0 && (
          <section className="ar-block">
            <h3>Evidence</h3>
            <div className="ar-images">
              {report.images.map((src, index) => (
                <a key={src} href={fileUrl(src)} target="_blank" rel="noreferrer" aria-label={`Open evidence photo ${index + 1}`}>
                  <img src={fileUrl(src)} alt={`Evidence ${index + 1}`} loading="lazy" />
                </a>
              ))}
            </div>
          </section>
        )}

        {report.auto_hidden && (
          <Alert variant="info">
            <b>Automatic action:</b> the listing was hidden from discovery when this report was filed (someone who collected it reported illness).
            {report.food?.moderation === 'HIDDEN' && live && ' Dismissing the report shows it again.'}
          </Alert>
        )}

        {!live && (
          <Alert variant={report.status === 'DISMISSED' ? 'info' : 'ok'}>
            <b>{RESOLUTION_LABELS[report.resolution ?? ''] ?? 'Closed'}</b>
            {report.resolved_at && ` · ${dateTime(report.resolved_at)}`}
            {report.resolution_note && <div className="au-susp">Note: {report.resolution_note}</div>}
          </Alert>
        )}

        {live ? (
          <section className="ar-block ar-resolve">
            <Textarea
              label="Resolution note (internal)"
              rows={2}
              maxLength={NOTE_MAX}
              placeholder="What you checked and why you decided this. Only admins see it."
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <div className="ar-actions">
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setDialog('DISMISS')}>
                Dismiss
              </Button>
              {a.warn && (
                <Button variant="outline" size="sm" disabled={busy} onClick={() => setDialog('WARN')}>
                  Warn {report.target_type === 'FOOD' ? 'provider' : 'user'}
                </Button>
              )}
              {a.hide_review && (
                <Button variant="outline" size="sm" disabled={busy} onClick={() => setDialog('HIDE_REVIEW')}>
                  Hide review
                </Button>
              )}
              {a.remove_listing && (
                <Button variant="danger" size="sm" disabled={busy} onClick={() => setDialog('REMOVE_LISTING')}>
                  Remove listing
                </Button>
              )}
              {a.suspend && (
                <Button variant="danger" size="sm" disabled={busy} onClick={() => setDialog('SUSPEND')}>
                  Suspend {report.target_type === 'FOOD' ? 'provider' : 'user'}
                </Button>
              )}
              <Button variant="primary" size="sm" disabled={busy} onClick={() => setDialog('RESOLVE')}>
                Resolve
              </Button>
            </div>
            <div className="ar-note-row">
              <button type="button" className="res-link" disabled={busy || !note.trim()} onClick={() => patch({ note: note.trim() }, 'Note added.')}>
                Save note without closing
              </button>
            </div>
          </section>
        ) : (
          a.reopen && (
            <div>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => patch({ status: 'OPEN' }, 'Report reopened.')}>
                Reopen report
              </Button>
            </div>
          )
        )}

        <section className="au-history">
          <h3>Timeline</h3>
          <ul>
            {report.events.map((event, index) => (
              <li key={index}>
                <span>
                  {EVENT_LABELS[event.type] ?? event.type.replace(/_/g, ' ').toLowerCase()}
                  {event.by ? ` · ${event.by}` : event.type === 'AUTO_HIDDEN' ? ' · automatic' : ''}
                </span>
                <small>{dateTime(event.at)}</small>
                {event.note && event.type !== 'STATUS_CHANGED' && <q>{event.note}</q>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {dialog && <ActionDialog report={report} type={dialog} note={note.trim() || null} onClose={() => setDialog(null)} onDone={closed} />}
    </aside>
  );
}

// ---------------------------------------------------------------------------

function Target({ report }: { report: AdminReportDetail }) {
  if (report.target_type === 'REVIEW' && report.review) {
    return (
      <section className="ar-card">
        <span className="ar-card-label">Reported review</span>
        <div className="ar-row">
          <Stars value={report.review.rating} /> <small>{shortDate(report.review.created_at)}</small>
          {report.review.hidden && <span className="af-mod removed">Hidden</span>}
        </div>
        {report.review.comment ? <q className="ar-review">{report.review.comment}</q> : <p className="au-muted">No comment, rating only.</p>}
        {report.review.tags.length > 0 && <small className="au-muted">{report.review.tags.map(tagLabel).join(' · ')}</small>}
        {report.food && <small className="au-muted">For {report.food.title}</small>}
      </section>
    );
  }
  if (!report.food) {
    return (
      <section className="ar-card">
        <span className="ar-card-label">Reported</span>
        <p className="au-muted">The listing no longer exists.</p>
      </section>
    );
  }
  const food = report.food;
  return (
    <section className="ar-card">
      <span className="ar-card-label">{report.target_type === 'FOOD' ? 'Reported listing' : 'At the pickup of'}</span>
      <div className="ar-food">
        <span className="res-thumb small">
          {food.cover_image_url ? <img src={fileUrl(food.cover_image_url)} alt="" /> : <Icon name="image" size="sm" />}
        </span>
        <div>
          <b>
            <VegMark isVeg={food.is_vegetarian} /> {food.title}
          </b>
          <small>
            #{food.food_post_id}
            {food.category && ` · ${food.category}`}
            {food.prepared_at && ` · prepared ${dateTime(food.prepared_at)}`}
          </small>
          <small>
            {food.quantities.collected} collected · {food.quantities.reserved} reserved of {food.quantities.total} {food.quantity_unit}
          </small>
          <div className="ar-row">
            <StatusBadge status={food.status} />
            {food.moderation && <span className={`af-mod ${food.moderation.toLowerCase()}`}>{food.moderation === 'HIDDEN' ? 'Hidden' : 'Removed'}</span>}
          </div>
        </div>
      </div>
      <Link to={`/admin/food-posts?post=${food.food_post_id}`} className="res-link ar-card-link">
        Open in Food posts
      </Link>
    </section>
  );
}

function Person({ report }: { report: AdminReportDetail }) {
  const person = report.person!;
  const h = person.earlier_reports;
  const history =
    h.total === 0
      ? 'No earlier reports'
      : `${h.total} earlier report${h.total === 1 ? '' : 's'} (${[h.actioned && `${h.actioned} actioned`, h.dismissed && `${h.dismissed} dismissed`, h.open && `${h.open} open`]
          .filter(Boolean)
          .join(', ')})`;
  return (
    <section className="ar-card">
      <span className="ar-card-label">{report.target_type === 'FOOD' ? 'Provider' : report.target_type === 'REVIEW' ? 'Review author' : 'Reported user'}</span>
      <div className="ar-food">
        <Avatar name={person.display_name} src={person.avatar_url} />
        <div>
          <b>
            {person.display_name} {person.status !== 'ACTIVE' && <StatusBadge status={person.status === 'ACTIVE' ? 'ACTIVE_USER' : person.status} />}
          </b>
          <small>
            {person.donations} donation{person.donations === 1 ? '' : 's'}
            {person.rating !== null && ` · ★ ${person.rating} (${person.review_count})`} · joined {shortDate(person.joined)}
          </small>
          <small className={h.actioned > 0 || h.open > 1 ? 'ar-warn' : ''}>History: {history}</small>
        </div>
      </div>
      <Link to={`/admin/users?user=${person.user_id}`} className="res-link ar-card-link">
        Open in Users
      </Link>
    </section>
  );
}

// ---------------------------------------------------------------------------

const DIALOG_TITLES: Record<ReportAction, string> = {
  DISMISS: 'Dismiss this report?',
  RESOLVE: 'Resolve without further action?',
  WARN: 'Send a warning',
  SUSPEND: 'Suspend the account',
  REMOVE_LISTING: 'Remove the listing',
  HIDE_REVIEW: 'Hide this review?',
};

function ActionDialog({
  report,
  type,
  note,
  onClose,
  onDone,
}: {
  report: AdminReportDetail;
  type: ReportAction;
  note: string | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [removeReason, setRemoveReason] = useState<RemoveReason | ''>(report.reason === 'ALLERGEN' ? 'ALLERGEN_MISREPRESENTED' : report.reason === 'UNSAFE' ? 'UNSAFE_ILLNESS' : '');
  const [alertCollected, setAlertCollected] = useState(report.illness);
  const [suspendReason, setSuspendReason] = useState<SuspensionReason | ''>(report.reason === 'NO_SHOW' ? 'NO_SHOWS' : report.target_type === 'FOOD' ? 'UNSAFE_FOOD' : '');
  const [days, setDays] = useState<7 | 30 | null>(7);
  const [invalid, setInvalid] = useState<string | null>(null);
  const name = report.person?.display_name ?? 'this user';
  const danger = type === 'SUSPEND' || type === 'REMOVE_LISTING';

  async function confirm() {
    const body: ActionBody = { type, note };
    if (type === 'WARN') {
      if (message.trim().length < 10) return setInvalid('Write at least 10 characters.');
      body.message = message.trim();
    }
    if (type === 'REMOVE_LISTING') {
      if (!removeReason) return setInvalid('Choose a reason.');
      body.remove_reason = removeReason;
      body.alert_collected = alertCollected;
    }
    if (type === 'SUSPEND') {
      if (!suspendReason) return setInvalid('Choose a reason.');
      body.suspend_reason = suspendReason;
      body.suspend_days = days;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await actOnAdminReport(report.report_id, body);
      const effects = result.effects;
      const extra = [
        typeof effects.cancelled_reservations === 'number' && effects.cancelled_reservations > 0 && `${effects.cancelled_reservations} reservation(s) cancelled`,
        typeof effects.alerted === 'number' && effects.alerted > 0 && `safety alert sent to ${effects.alerted}`,
        effects.listing_unhidden === true && 'listing visible again',
      ].filter(Boolean);
      onDone(`${report.code} closed: ${RESOLUTION_LABELS[result.resolution]?.toLowerCase() ?? 'done'}.${extra.length ? ` ${extra.join('; ')}.` : ''}`);
    } catch (err) {
      setError(getApiError(err, 'Could not close this report.').message);
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      iconVariant={danger ? 'danger' : type === 'RESOLVE' ? 'success' : undefined}
      title={DIALOG_TITLES[type]}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={confirm} isLoading={saving}>
            {type === 'DISMISS' ? 'Dismiss' : type === 'RESOLVE' ? 'Resolve' : DIALOG_TITLES[type].replace('?', '')}
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        {type === 'DISMISS' && (
          <p>
            Use this when the report doesn't show a breach of the rules.
            {report.auto_hidden && report.food?.moderation === 'HIDDEN' && ' The listing, hidden automatically, will be visible again.'}
          </p>
        )}
        {type === 'RESOLVE' && <p>Closes the report without warning, removing or suspending anyone. Use it when the problem is already sorted.</p>}
        {type === 'HIDE_REVIEW' && <p>The review stops showing and no longer counts toward {name}'s rating. The author still sees it, marked as removed.</p>}
        {type === 'WARN' && (
          <>
            <p>{name} gets this as a notification and by email. Their account isn't restricted.</p>
            <Textarea
              label="Message"
              required
              rows={4}
              maxLength={NOTE_MAX}
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                setInvalid(null);
              }}
              error={invalid ?? undefined}
            />
          </>
        )}
        {type === 'REMOVE_LISTING' && (
          <>
            <p>
              <b>{report.food?.title}</b> is cancelled (if still live), its active reservations are cancelled, and the provider is told why. This can't
              be undone.
            </p>
            <Select
              label="Reason"
              required
              value={removeReason}
              onChange={(event) => {
                setRemoveReason(event.target.value as RemoveReason);
                setInvalid(null);
              }}
              options={[{ value: '', label: 'Choose a reason' }, ...REMOVE_REASONS]}
              error={invalid ?? undefined}
            />
            {report.food && report.food.quantities.collected > 0 && (
              <Checkbox
                checked={alertCollected}
                onChange={(event) => setAlertCollected(event.target.checked)}
                label="Send a safety alert to everyone who already collected it (notification and email)"
              />
            )}
          </>
        )}
        {type === 'SUSPEND' && (
          <>
            <p>
              {name} is logged out everywhere. Their active reservations and open food posts are cancelled, and the people affected are notified.
            </p>
            <Select
              label="Reason"
              required
              value={suspendReason}
              onChange={(event) => {
                setSuspendReason(event.target.value as SuspensionReason);
                setInvalid(null);
              }}
              options={[{ value: '', label: 'Choose a reason' }, ...SUSPENSION_REASONS]}
              error={invalid ?? undefined}
            />
            <div className="au-field">
              <span className="au-label">Duration</span>
              <div className="res-seg" role="radiogroup" aria-label="Duration">
                {([7, 30, null] as const).map((d) => (
                  <button key={String(d)} type="button" role="radio" aria-checked={days === d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
                    {d === null ? 'Permanent' : `${d} days`}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        <p className="au-muted">
          The reporter is told their report was reviewed, not what was done.{note ? ' Your resolution note is saved with it.' : ''}
        </p>
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
