import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { editReview, getGivenReviews, getPendingReviews, getReceivedReviews, getReviewSummary, submitReview } from '../api/reviews.api';
import { ReviewForm } from '../components/ReviewForm';
import { Stars } from '../components/Stars';
import type { PendingReview, ReviewPage, ReviewSummary } from '../types/reviews.types';
import { REVIEW_TAGS, roleTag, shortDay, tagLabel } from '../utils/tags';
import '../../reservations/pages/Reservations.scss';
import './Reviews.scss';

type Tab = 'to' | 'received' | 'given';
const TABS: { value: Tab; label: string; count: keyof ReviewSummary['counts'] }[] = [
  { value: 'to', label: 'To review', count: 'to_review' },
  { value: 'received', label: 'Received', count: 'received' },
  { value: 'given', label: 'Given', count: 'given' },
];
const isTab = (value: string | null): value is Tab => TABS.some((t) => t.value === value);

// /reviews (wireframe U23). Reviews unlock once a pickup is verified.
export default function ReviewsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const param = searchParams.get('tab');
  const tab: Tab = isTab(param) ? param : 'to';

  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getReviewSummary()
      .then((answer) => live && setSummary(answer))
      .catch((err) => live && setError(getApiError(err, 'Could not load your reviews.').message));
    return () => {
      live = false;
    };
  }, [version]);

  function changed(message: string) {
    setNotice(message);
    setVersion((v) => v + 1);
  }

  return (
    <div className="res-page rv-page">
      <div className="res-head">
        <div>
          <h1>Reviews</h1>
          <p>Rate your food-sharing experiences. Reviews unlock after a pickup is completed.</p>
        </div>
      </div>

      {notice && (
        <Alert variant="ok" className="res-gap">
          <div className="res-alert-row">
            <span>{notice}</span>
            <button type="button" className="res-link" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      )}
      {error && (
        <Alert variant="danger" className="res-gap">
          {error}
        </Alert>
      )}

      <div className="res-layout">
        <div className="res-main">
          <div className="res-tabs" role="tablist" aria-label="Reviews">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={tab === t.value}
                className={tab === t.value ? 'on' : ''}
                onClick={() => setSearchParams(t.value === 'to' ? {} : { tab: t.value }, { replace: true })}
              >
                {t.label}
                {summary && <span className="res-tab-count">{summary.counts[t.count]}</span>}
              </button>
            ))}
          </div>

          {tab === 'to' && <PendingList key={version} onDone={changed} />}
          {tab === 'received' && <ReviewList key={`r${version}`} kind="received" />}
          {tab === 'given' && <ReviewList key={`g${version}`} kind="given" onEdited={changed} />}
        </div>

        <aside className="res-side">
          <SummaryCard summary={summary} />
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PendingList({ onDone }: { onDone: (message: string) => void }) {
  const [items, setItems] = useState<PendingReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getPendingReviews()
      .then((answer) => live && setItems(answer))
      .catch((err) => live && setError(getApiError(err, 'Could not load pickups to review.').message));
    return () => {
      live = false;
    };
  }, []);

  if (error) return <Alert variant="danger">{error}</Alert>;
  if (!items) return <div className="res-skeleton tall" aria-busy="true" />;
  if (items.length === 0) {
    return (
      <div className="res-empty">
        <div className="res-empty-icon">
          <Icon name="star" size="lg" />
        </div>
        <h3>You're all caught up</h3>
        <p>When a pickup is verified, you can review the other person here for 30 days.</p>
      </div>
    );
  }

  return (
    <div className="rv-stack">
      {items.map((item) => (
        <section key={item.reservation_id} className="res-card rv-card">
          <div className="rv-person">
            <Avatar name={item.other.display_name} src={item.other.avatar_url} />
            <div className="rv-person-text">
              <b>{item.other.display_name}</b>
              <small>
                {item.role === 'PROVIDER' ? 'You collected' : 'Collected'}{' '}
                <Link to={item.role === 'PROVIDER' ? `/my/reservations/${item.reservation_id}` : `/my/posts/${item.post.food_post_id}`} className="res-link">
                  {item.post.title}
                </Link>{' '}
                · {item.quantity} {item.quantity_unit} · {shortDay(item.collected_at)}
              </small>
            </div>
            <span className="rv-role">{roleTag(item.role)}</span>
          </div>
          <ReviewForm
            id={`p${item.reservation_id}`}
            tags={item.tags}
            submitLabel="Submit review"
            footnote={
              <>
                Reviews are public and can be edited for 7 days.{' '}
                <Link to={`/report?reservation=${item.reservation_id}`} className="rv-report">
                  Problem with this pickup? Report it
                </Link>
              </>
            }
            onSubmit={async (input) => {
              await submitReview(item.reservation_id, input);
              onDone(`Thanks for reviewing ${item.other.display_name}. It helps the community.`);
            }}
          />
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ReviewList({ kind, onEdited }: { kind: 'received' | 'given'; onEdited?: (message: string) => void }) {
  const [pages, setPages] = useState<ReviewPage[]>([]);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    (kind === 'received' ? getReceivedReviews(page) : getGivenReviews(page))
      .then((answer) => live && setPages((current) => [...current.filter((p) => p.page < page), answer]))
      .catch((err) => live && setError(getApiError(err, 'Could not load reviews.').message));
    return () => {
      live = false;
    };
  }, [kind, page]);

  const items = pages.flatMap((p) => p.items);
  const last = pages[pages.length - 1];

  if (error) return <Alert variant="danger">{error}</Alert>;
  if (!last) return <div className="res-skeleton tall" aria-busy="true" />;
  if (items.length === 0) {
    return (
      <div className="res-empty">
        <div className="res-empty-icon">
          <Icon name="star" size="lg" />
        </div>
        <h3>{kind === 'received' ? 'No reviews yet' : "You haven't written any reviews"}</h3>
        <p>{kind === 'received' ? 'Reviews from people you share food with will show here.' : 'Reviews you write after a pickup will show here.'}</p>
      </div>
    );
  }

  return (
    <>
      <section className="res-card rv-list">
        {items.map((review) => (
          <article key={review.review_id} className="rv-item">
            <Avatar name={review.other.display_name} src={review.other.avatar_url} size="sm" />
            <div className="rv-item-body">
              <div className="rv-item-head">
                <b>{kind === 'given' ? `To ${review.other.display_name}` : review.other.display_name}</b>
                <small>
                  {shortDay(review.created_at)}
                  {review.updated_at && ' · edited'}
                </small>
              </div>
              <div className="rv-item-meta">
                <Stars value={review.rating} />
                <span className="rv-role">{roleTag(review.role)}</span>
                {review.post && <span className="rv-post">{review.post.title}</span>}
              </div>

              {editing === review.review_id ? (
                <ReviewForm
                  id={`e${review.review_id}`}
                  tags={REVIEW_TAGS[review.role]}
                  initial={{ rating: review.rating, tags: review.tags, comment: review.comment }}
                  submitLabel="Save changes"
                  onCancel={() => setEditing(null)}
                  onSubmit={async (input) => {
                    await editReview(review.review_id, input);
                    setEditing(null);
                    onEdited?.('Your review was updated.');
                  }}
                />
              ) : (
                <>
                  {review.comment && <p className="rv-comment">{review.comment}</p>}
                  {review.tags.length > 0 && (
                    <div className="rv-chips static">
                      {review.tags.map((tag) => (
                        <span key={tag} className="rv-chip on">
                          {tagLabel(tag)}
                        </span>
                      ))}
                    </div>
                  )}
                  {review.hidden && <p className="rv-hidden">Removed by the NeighborBite team after a report. It isn't shown to anyone.</p>}
                  <div className="rv-item-actions">
                    {kind === 'given' && review.can_edit && (
                      <button type="button" className="res-link" onClick={() => setEditing(review.review_id)}>
                        Edit
                      </button>
                    )}
                    {kind === 'received' && (
                      <Link to={`/report?review=${review.review_id}`} className="rv-report">
                        Report this review
                      </Link>
                    )}
                  </div>
                </>
              )}
            </div>
          </article>
        ))}
      </section>
      {last.page < last.total_pages && (
        <div className="rv-more">
          <Button variant="outline" size="sm" onClick={() => setPage(last.page + 1)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

function SummaryCard({ summary }: { summary: ReviewSummary | null }) {
  if (!summary) return <div className="res-card res-skeleton" aria-busy="true" />;
  const { rating } = summary;
  const max = Math.max(1, ...rating.distribution.map((d) => d.count));

  return (
    <section className="res-card rv-summary">
      <div className="rv-score">
        <div>
          <div className="rv-score-value">{rating.average ?? '–'}</div>
          {rating.average !== null && <Stars value={rating.average} size="md" />}
          <small>
            {rating.count} review{rating.count === 1 ? '' : 's'}
          </small>
        </div>
        <ul className="rv-bars" aria-label="Ratings by stars">
          {rating.distribution.map((d) => (
            <li key={d.stars}>
              <span className="rv-bar-label">{d.stars}★</span>
              <span className="rv-bar-track">
                <span className="rv-bar-fill" style={{ width: `${(d.count / max) * 100}%` }} />
              </span>
              <span className="rv-bar-count">{d.count}</span>
            </li>
          ))}
        </ul>
      </div>

      {(rating.by_role.PROVIDER.count > 0 || rating.by_role.RECEIVER.count > 0) && (
        <dl className="res-kv rv-roles">
          <dt>As provider</dt>
          <dd>{rating.by_role.PROVIDER.average !== null ? `★ ${rating.by_role.PROVIDER.average} (${rating.by_role.PROVIDER.count})` : 'No reviews'}</dd>
          <dt>As receiver</dt>
          <dd>{rating.by_role.RECEIVER.average !== null ? `★ ${rating.by_role.RECEIVER.average} (${rating.by_role.RECEIVER.count})` : 'No reviews'}</dd>
        </dl>
      )}

      {rating.top_tags.length > 0 && (
        <>
          <h3 className="res-side-title">Mentioned most</h3>
          <div className="rv-chips static">
            {rating.top_tags.map((t) => (
              <span key={t.tag} className="rv-chip on">
                {tagLabel(t.tag)} · {t.count}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
