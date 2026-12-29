import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { Checkbox } from '../../../shared/common-components/Checkbox/Checkbox';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { useConfig } from '../../../shared/config/ConfigContext';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { PhotoPicker, type Photo } from '../../food/components/PhotoPicker';
import { releasePhoto } from '../../food/utils/photos';
import { Stars } from '../../reviews/components/Stars';
import { shortDay } from '../../reviews/utils/tags';
import { getMyReports, getReportContext, submitReport } from '../api/reports.api';
import type { MyReport, ReportContext, ReportRef, ReportResult } from '../types/reports.types';
import '../../reservations/pages/Reservations.scss';
import '../../food/pages/PostFoodPage.scss';
import './Report.scss';

const DETAILS_MIN = 10;
const DETAILS_MAX = 2000;
const MAX_IMAGES = 3;

/** One line under each reason, as in the wireframe. */
const REASON_HINTS: Record<string, string> = {
  UNSAFE: 'Smell, mould, temperature, contamination',
  ALLERGEN: "Contained an allergen that wasn't listed",
  WRONG_INFO: 'Quantity, type or location is incorrect',
  INAPPROPRIATE: 'Offensive, fake or not actually food',
  USER_BEHAVIOUR: 'Rude, unsafe or threatening',
  NO_SHOW: "Reserved but didn't come or cancel",
  OFFENSIVE_REVIEW: 'Abusive, hateful or personal',
  FALSE_REVIEW: "Describes something that didn't happen",
  OTHER: 'Something else',
};

function readRef(search: URLSearchParams): ReportRef | null {
  const num = (key: string) => {
    const value = Number(search.get(key));
    return Number.isInteger(value) && value > 0 ? value : undefined;
  };
  const ref = { food: num('food'), reservation: num('reservation'), review: num('review') };
  return ref.food || ref.reservation || ref.review ? ref : null;
}

// /report?food=:id | ?reservation=:id | ?review=:id (wireframe U24)
export default function ReportPage() {
  const [searchParams] = useSearchParams();
  const ref = readRef(searchParams);
  const refKey = JSON.stringify(ref);

  const [context, setContext] = useState<ReportContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(ref ? null : 'Open this page from a food post, a reservation or a review.');
  const [mine, setMine] = useState<MyReport[] | null>(null);
  const [done, setDone] = useState<ReportResult | null>(null);

  useEffect(() => {
    const current = JSON.parse(refKey) as ReportRef | null;
    if (!current) return;
    let live = true;
    getReportContext(current)
      .then((answer) => live && setContext(answer))
      .catch((err) => live && setLoadError(getApiError(err, 'Could not open the report form.').message));
    return () => {
      live = false;
    };
  }, [refKey]);

  useEffect(() => {
    let live = true;
    getMyReports()
      .then((answer) => live && setMine(answer))
      .catch(() => live && setMine([]));
    return () => {
      live = false;
    };
  }, [done]);

  const backTo = !context
    ? '/app'
    : context.kind === 'REVIEW'
      ? '/reviews?tab=received'
      : context.reservation
        ? `/my/reservations/${context.reservation.reservation_id}`
        : context.food
          ? `/food/${context.food.food_post_id}`
          : '/app';
  const backLabel = context?.kind === 'REVIEW' ? 'Reviews' : (context?.food?.title ?? 'Back');

  return (
    <div className="res-page rp-page">
      <nav className="res-crumbs" aria-label="Breadcrumb">
        <Link to={backTo}>{backLabel}</Link>
        <Icon name="right" size="sm" />
        <span className="current">Report a problem</span>
      </nav>
      <div className="res-head">
        <div>
          <h1>Report a problem</h1>
          <p>Reports are confidential and reviewed by our safety team, usually within 2 hours.</p>
        </div>
      </div>

      <div className="res-layout">
        <div className="res-main">
          {loadError ? (
            <Alert variant="danger">{loadError}</Alert>
          ) : !context || !ref ? (
            <div className="res-skeleton tall" aria-busy="true" />
          ) : done ? (
            <Submitted result={done} backTo={backTo} />
          ) : (
            <ReportForm context={context} reportRef={ref} onDone={setDone} />
          )}
        </div>

        <aside className="res-side">
          <section className="res-card">
            <h3 className="res-side-title">My submitted reports</h3>
            {!mine ? (
              <div className="res-skeleton" aria-busy="true" />
            ) : mine.length === 0 ? (
              <p className="rp-muted">You haven't reported anything.</p>
            ) : (
              <ul className="rp-mine">
                {mine.slice(0, 6).map((report) => (
                  <li key={report.report_id}>
                    <div>
                      <b>{report.subject}</b>
                      <small>
                        {report.reason_label} · {shortDay(report.created_at)} · <span className="res-mono">{report.code}</span>
                      </small>
                    </div>
                    <StatusBadge status={report.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="res-card">
            <h3 className="res-side-title">What happens next</h3>
            <ol className="rp-steps">
              <li className="done">
                <b>Report received</b>
                <small>You'll get a confirmation</small>
              </li>
              <li>
                <b>Under review</b>
                <small>Urgent reports are reviewed first</small>
              </li>
              <li>
                <b>Action taken</b>
                <small>We'll tell you when it's closed. What happens to the other person stays private.</small>
              </li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ReportForm({ context, reportRef, onDone }: { context: ReportContext; reportRef: ReportRef; onDone: (result: ReportResult) => void }) {
  const { config } = useConfig();
  const navigate = useNavigate();
  const [reason, setReason] = useState('');
  const [illness, setIllness] = useState(false);
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [hideProvider, setHideProvider] = useState(false);
  const [errors, setErrors] = useState<{ reason?: string; details?: string }>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = context.reasons.find((r) => r.value === reason);
  const earlier = chosen ? context.already_reported[chosen.target] : null;
  const askIllness = context.illness_question && chosen?.target === 'FOOD';

  async function submit() {
    const next: typeof errors = {};
    if (!reason) next.reason = "Choose what's wrong.";
    if (details.trim().length < DETAILS_MIN) next.details = `Describe what happened (at least ${DETAILS_MIN} characters).`;
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setError(null);
    try {
      const result = await submitReport(
        reportRef,
        { reason, illness: askIllness && illness, details: details.trim(), hide_provider: context.can_hide_provider && hideProvider },
        photos.map((p) => p.file).filter((f): f is File => f !== undefined),
      );
      photos.forEach(releasePhoto);
      onDone(result);
    } catch (err) {
      setError(getApiError(err, 'Could not send your report.').message);
      setSaving(false);
    }
  }

  return (
    <section className="res-card rp-form">
      <Subject context={context} />

      <fieldset className="rp-field">
        <legend>
          What's wrong? <span className="rp-req">*</span>
        </legend>
        <div className="rp-reasons" role="radiogroup">
          {context.reasons.map((r) => (
            <label key={r.value} className={`rp-reason${reason === r.value ? ' on' : ''}`}>
              <input
                type="radio"
                name="reason"
                value={r.value}
                checked={reason === r.value}
                onChange={() => {
                  setReason(r.value);
                  setErrors((e) => ({ ...e, reason: undefined }));
                }}
                className="sr-only"
              />
              <b>{r.label}</b>
              <span>{REASON_HINTS[r.value] ?? ''}</span>
            </label>
          ))}
        </div>
        {errors.reason && <span className="rp-error">{errors.reason}</span>}
      </fieldset>

      {earlier && (
        <Alert variant="info">
          You've already reported this ({earlier.code}, {earlier.status.replace('_', ' ').toLowerCase()}). We'll look at that report; you can't send
          a second one about the same thing.
        </Alert>
      )}

      {askIllness && (
        <div className="rp-field">
          <span className="rp-legend" id="rp-illness">
            Did anyone become unwell after eating it?
          </span>
          <div className="res-seg" role="radiogroup" aria-labelledby="rp-illness">
            <button type="button" role="radio" aria-checked={!illness} className={!illness ? 'on' : ''} onClick={() => setIllness(false)}>
              No
            </button>
            <button type="button" role="radio" aria-checked={illness} className={illness ? 'on' : ''} onClick={() => setIllness(true)}>
              Yes
            </button>
          </div>
          {illness && (
            <Alert variant="danger">
              <b>If someone feels unwell, seek medical help immediately</b> and call your local emergency number. This report is marked{' '}
              <b>urgent</b>
              {context.collected ? ' and the listing is hidden while we investigate.' : '.'}
            </Alert>
          )}
        </div>
      )}

      <Textarea
        label="Details"
        required
        rows={4}
        maxLength={DETAILS_MAX}
        placeholder={context.kind === 'FOOD' ? 'What happened? When did you collect it?' : 'What happened?'}
        value={details}
        onChange={(event) => {
          setDetails(event.target.value);
          setErrors((e) => ({ ...e, details: undefined }));
        }}
        error={errors.details}
        hint={details.length > DETAILS_MAX * 0.8 ? `${details.length}/${DETAILS_MAX}` : undefined}
      />

      <div className="rp-field">
        <span className="rp-legend">Photos (optional)</span>
        <PhotoPicker photos={photos} onChange={setPhotos} max={MAX_IMAGES} cover={false} />
        <span className="rp-muted">Up to {MAX_IMAGES} images, {config.max_image_mb} MB each. Only our safety team sees them.</span>
      </div>

      {context.can_hide_provider && context.person && !context.provider_hidden && (
        <Checkbox
          checked={hideProvider}
          onChange={(event) => setHideProvider(event.target.checked)}
          label={`Hide ${context.person.display_name}'s listings from me`}
        />
      )}
      {context.provider_hidden && context.person && (
        <p className="rp-muted">You've already hidden {context.person.display_name}'s listings. You can show them again in Settings.</p>
      )}

      {error && <Alert variant="danger">{error}</Alert>}

      <div className="rp-actions">
        <Button variant="ghost" onClick={() => navigate(-1)} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" onClick={submit} isLoading={saving} disabled={Boolean(earlier)}>
          Submit report
        </Button>
      </div>
    </section>
  );
}

function Subject({ context }: { context: ReportContext }) {
  if (context.kind === 'REVIEW' && context.review) {
    return (
      <div className="rp-subject">
        <Avatar name={context.person?.display_name ?? 'Deleted user'} src={context.person?.avatar_url ?? null} />
        <div>
          <b>Review by {context.person?.display_name ?? 'a deleted user'}</b>
          <div className="rp-subject-meta">
            <Stars value={context.review.rating} /> · {shortDay(context.review.created_at)}
            {context.food && ` · ${context.food.title}`}
          </div>
          {context.review.comment && <q className="rp-quote">{context.review.comment}</q>}
        </div>
      </div>
    );
  }
  if (context.kind === 'USER' && context.person) {
    return (
      <div className="rp-subject">
        <Avatar name={context.person.display_name} src={context.person.avatar_url} />
        <div>
          <b>{context.person.display_name}</b>
          <div className="rp-subject-meta">
            {context.food ? `Reserved ${context.reservation?.quantity ?? ''} from ${context.food.title}` : 'Receiver'}
          </div>
        </div>
      </div>
    );
  }
  if (!context.food) return null;
  return (
    <div className="rp-subject">
      <span className="res-thumb small">
        {context.food.cover_image_url ? <img src={fileUrl(context.food.cover_image_url)} alt="" /> : <Icon name="image" size="sm" />}
      </span>
      <div>
        <b>{context.food.title}</b>
        <div className="rp-subject-meta">
          {[context.person?.display_name, context.food.category, `posted ${shortDay(context.food.created_at)}`].filter(Boolean).join(' · ')}
        </div>
        <span className="res-mono rp-id">#{context.food.food_post_id}</span>
      </div>
    </div>
  );
}

function Submitted({ result, backTo }: { result: ReportResult; backTo: string }) {
  const navigate = useNavigate();
  return (
    <section className="res-card rp-done">
      <span className="rp-done-icon">
        <Icon name="check-c" size="lg" />
      </span>
      <h2>Report submitted</h2>
      <p>
        Thanks for telling us. Your report ID is <b className="res-mono">{result.code}</b>.{' '}
        {result.priority === 'URGENT' ? 'Urgent reports are reviewed first.' : 'Our safety team usually reviews reports within 2 hours.'}
      </p>
      {result.listing_hidden && <Alert variant="info">The listing is hidden from Find food while we investigate.</Alert>}
      {result.priority === 'URGENT' && (
        <Alert variant="danger">If anyone feels unwell, please seek medical help and call your local emergency number.</Alert>
      )}
      <div className="rp-actions">
        <Button variant="primary" onClick={() => navigate(backTo)}>
          Done
        </Button>
      </div>
    </section>
  );
}
