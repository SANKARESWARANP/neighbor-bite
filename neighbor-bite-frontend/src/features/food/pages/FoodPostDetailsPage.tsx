import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { QuantityBar } from '../../../shared/common-components/QuantityBar/QuantityBar';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { getManagedFoodPost } from '../api/food.api';
import { CancelPostModal } from '../components/CancelPostModal';
import { ProviderCancelModal } from '../components/ProviderCancelModal';
import type { ManagedFoodPost, PostReservation } from '../types/food.types';
import { postCancelReasonLabel, PROVIDER_CANCEL_REASONS } from '../utils/providerCancelReasons';
import { dayAndTime, timeLeft } from '../utils/time';
// Layout, cards, timeline and key-value list come from the reservation pages.
import '../../reservations/pages/Reservations.scss';
import './MyFoodPosts.scss';

const OPEN_STATUSES = ['AVAILABLE', 'PARTIALLY_RESERVED', 'FULLY_RESERVED'];

const RECEIVER_REASONS: Record<string, string> = {
  CANT_MAKE_IT: "couldn't get there in time",
  FOUND_ELSEWHERE: 'found food elsewhere',
  BY_MISTAKE: 'reserved by mistake',
};
const PROVIDER_REASONS: Record<string, string> = Object.fromEntries(
  PROVIDER_CANCEL_REASONS.filter((r) => r.value !== 'OTHER').map((r) => [r.value, r.label]),
);

// /my/posts/:id. Keyed by id so another post starts fresh.
export default function FoodPostDetailsPage() {
  const { id } = useParams();
  const postId = /^\d+$/.test(id ?? '') ? Number(id) : null;
  return postId ? <DetailsView key={postId} postId={postId} /> : <Missing />;
}

function Missing() {
  return (
    <div className="res-empty">
      <div className="res-empty-icon">
        <Icon name="box" size="lg" />
      </div>
      <h3>Food post not found</h3>
      <p>It may belong to another account, or the link is wrong.</p>
      <Link to="/my/posts" className="btn btn-primary btn-sm">
        Back to my food posts
      </Link>
    </div>
  );
}

interface LoadState {
  version: number;
  post?: ManagedFoodPost;
  error?: string;
  notFound?: boolean;
}

function DetailsView({ postId }: { postId: number }) {
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [cancelling, setCancelling] = useState<PostReservation | null>(null);
  const [cancellingPost, setCancellingPost] = useState(false);
  // Set by the edit page after saving.
  const savedNotice = (useLocation().state as { notice?: string } | null)?.notice ?? null;
  const [notice, setNotice] = useState<string | null>(savedNotice);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getManagedFoodPost(postId)
      .then((answer) => {
        if (cancelled) return;
        setLoaded({ version, post: answer });
        setNow(Date.now());
      })
      .catch((error) => {
        if (cancelled) return;
        const info = getApiError(error, 'Could not load this food post.');
        setLoaded((current) => ({
          version,
          post: current?.post,
          notFound: info.status === 404,
          error: info.message,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [postId, version]);

  const post = loaded?.post;
  if (loaded?.notFound && !post) return <Missing />;
  if (!post) {
    return loaded?.error ? (
      <Alert variant="danger">
        <div className="res-alert-row">
          <span>{loaded.error}</span>
          <Button size="sm" variant="outline" onClick={() => setVersion((v) => v + 1)}>
            Try again
          </Button>
        </div>
      </Alert>
    ) : (
      <div className="res-page">
        <div className="res-skeleton tall" />
      </div>
    );
  }

  const open = OPEN_STATUSES.includes(post.status);
  const until = new Date(post.available_until);
  const left = open ? timeLeft(until, now) : null;
  const unit = post.quantity_unit;
  const cover = post.images[0]?.image_url ?? null;
  const total = post.reservations.length;

  return (
    <div className="res-page">
      <nav className="res-crumbs" aria-label="Breadcrumb">
        <Link to="/my/posts">My food posts</Link>
        <Icon name="right" size="sm" />
        <span className="current">{post.title}</span>
      </nav>

      <div className="res-head">
        <div className="mfp-head">
          <span className="res-thumb mfp-head-thumb">
            {cover ? <img src={fileUrl(cover)} alt="" /> : <Icon name="image" />}
          </span>
          <div>
            <div className="res-title-row">
              <VegMark isVeg={post.is_vegetarian} />
              <h1>{post.title}</h1>
              <StatusBadge status={post.status} />
            </div>
            <p>
              {post.category && <>{post.category.name} · </>}
              Posted {dayAndTime(new Date(post.created_at), now, true)} ·{' '}
              {open ? (
                <>
                  Collect by <b className="mfp-deadline">{dayAndTime(until, now, true)}</b>
                  {left && ` (${left})`}
                </>
              ) : (
                <>Collection closed {dayAndTime(until, now, true)}</>
              )}
            </p>
          </div>
        </div>
        <div className="res-actions">
          <Link to={`/food/${post.food_post_id}`} className="btn btn-ghost btn-sm">
            <Icon name="eye" size="sm" />
            See public page
          </Link>
          {post.can_edit && (
            <Link to={`/my/posts/${post.food_post_id}/edit`} className="btn btn-ghost btn-sm">
              <Icon name="edit" size="sm" />
              Edit
            </Link>
          )}
          {post.can_cancel && (
            <Button
              variant="danger-outline"
              size="sm"
              onClick={() => {
                setNotice(null);
                setCancellingPost(true);
              }}
            >
              Cancel post
            </Button>
          )}
          {post.pending_pickups > 0 && (
            <Link to="/my/verify" className="btn btn-primary btn-sm">
              <Icon name="scan" size="sm" />
              Verify pickup
            </Link>
          )}
        </div>
      </div>

      {notice && (
        <Alert variant="ok" className="res-gap">
          {notice}
        </Alert>
      )}
      {post.moderation === 'HIDDEN' && (
        <Alert variant="info" className="res-gap">
          <b>Hidden while the NeighborBite team reviews it.</b> It isn't shown on Find food and nobody new can reserve it.
          Reservations already made still stand.
        </Alert>
      )}
      {post.moderation === 'REMOVED' && (
        <Alert variant="danger" className="res-gap">
          <b>Removed by the NeighborBite team.</b> We've sent you a notification with the reason.
        </Alert>
      )}
      {loaded?.error && (
        <Alert variant="danger" className="res-gap">
          <div className="res-alert-row">
            <span>{loaded.error}</span>
            <Button size="sm" variant="outline" onClick={() => setVersion((v) => v + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      <div className="res-layout">
        <div className="res-main">
          <section className="res-card">
            <QuantityBar
              size="lg"
              showSummary
              total={post.quantities.total}
              available={post.quantities.available}
              reserved={post.quantities.reserved}
              collected={post.quantities.collected}
              unit={unit}
            />
          </section>

          <section className="res-card mfp-table-card">
            <div className="res-card-head mfp-card-pad">
              <h2>Reservations</h2>
              <span className="res-muted-inline">
                {total} total · {post.pending_pickups} waiting for pickup
              </span>
            </div>
            {total === 0 ? (
              <p className="mfp-none">
                {open ? 'No one has reserved this yet. Reservations will show up here.' : 'No one reserved this post.'}
              </p>
            ) : (
              <div className="mfp-table-wrap">
                <table className="mfp-table">
                  <thead>
                    <tr>
                      <th>Receiver</th>
                      <th className="num">Qty</th>
                      <th>Reserved</th>
                      <th>Status</th>
                      <th className="right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {post.reservations.map((reservation) => (
                      <ReservationRow
                        key={reservation.reservation_id}
                        reservation={reservation}
                        now={now}
                        onCancel={() => {
                          setNotice(null);
                          setCancelling(reservation);
                        }}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="res-side">
          <section className="res-card">
            <h3 className="res-side-title">Activity</h3>
            <ul className="res-timeline">
              {activity(post).map((event) => (
                <li key={event.key} className={event.tone}>
                  <b>{event.title}</b>
                  <small>
                    {dayAndTime(event.at, now, true)}
                    {event.detail && ` · ${event.detail}`}
                  </small>
                </li>
              ))}
            </ul>
          </section>

          <section className="res-card">
            <h3 className="res-side-title">Safety summary</h3>
            <dl className="res-kv">
              <dt>Prepared</dt>
              <dd>{post.prepared_at ? dayAndTime(new Date(post.prepared_at), now, true) : 'Not given'}</dd>
              <dt>Allergens</dt>
              <dd>{post.allergens.length ? post.allergens.map((a) => a.name).join(', ') : 'None listed'}</dd>
              {post.pickup && (
                <>
                  <dt>Pickup</dt>
                  <dd>{[post.pickup.label, post.pickup.address_line, post.pickup.city].filter(Boolean).join(', ')}</dd>
                </>
              )}
            </dl>
          </section>
        </aside>
      </div>

      {cancelling && (
        <ProviderCancelModal
          reservationId={cancelling.reservation_id}
          receiverName={cancelling.receiver.display_name}
          amount={`${cancelling.quantity} ${unit}`}
          postOpen={open}
          onClose={() => setCancelling(null)}
          onCancelled={() => {
            setNotice(
              open
                ? `Reservation cancelled. ${cancelling.quantity} ${unit} went back to available.`
                : 'Reservation cancelled.',
            );
            setCancelling(null);
            setVersion((v) => v + 1);
          }}
        />
      )}

      {cancellingPost && (
        <CancelPostModal
          post={post}
          receiverNames={post.reservations.filter((r) => r.status === 'ACTIVE').map((r) => r.receiver.display_name)}
          onClose={() => setCancellingPost(false)}
          onCancelled={(result) => {
            setNotice(
              result.cancelled_reservations > 0
                ? `Post cancelled. ${result.cancelled_reservations} reservation${
                    result.cancelled_reservations === 1 ? ' was' : 's were'
                  } cancelled and the receivers notified.`
                : 'Post cancelled.',
            );
            setCancellingPost(false);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}

function receiverLine(receiver: PostReservation['receiver']) {
  if (receiver.pickups === 0 && receiver.rating === null) return 'New user';
  const parts = [];
  if (receiver.rating !== null) parts.push(`★ ${receiver.rating.toFixed(1)}`);
  parts.push(`${receiver.pickups} pickup${receiver.pickups === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

function ReservationRow({
  reservation,
  now,
  onCancel,
}: {
  reservation: PostReservation;
  now: number;
  onCancel: () => void;
}) {
  const { receiver, status } = reservation;

  let outcome: string | null = null;
  if (status === 'COMPLETED' && reservation.verified_at) {
    outcome = `${dayAndTime(new Date(reservation.verified_at), now, true)}${
      reservation.verified_method ? ` · ${reservation.verified_method}` : ''
    }`;
  } else if (status === 'EXPIRED') {
    outcome = 'Not collected';
  } else if (status.startsWith('CANCELLED')) {
    outcome = `${reservation.quantity} released`;
  }

  return (
    <tr>
      <td>
        <div className="mfp-receiver">
          <Avatar name={receiver.display_name} src={receiver.avatar_url} size="sm" />
          <div>
            <b>{receiver.display_name}</b>
            <small>{receiverLine(receiver)}</small>
          </div>
        </div>
      </td>
      <td className="num">{reservation.quantity}</td>
      <td>{dayAndTime(new Date(reservation.created_at), now, true)}</td>
      <td>
        <StatusBadge status={status} />
      </td>
      <td className="right">
        {reservation.can_cancel ? (
          <div className="mfp-acts">
            <Link to="/my/verify" className="btn btn-soft btn-xs">
              Verify
            </Link>
            <Button variant="ghost" size="xs" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        ) : (
          <span className="mfp-outcome">
            {outcome}
            {(status === 'COMPLETED' || status === 'EXPIRED') && (
              <Link to={`/report?reservation=${reservation.reservation_id}`} className="mfp-report" title={`Report ${receiver.display_name}`}>
                Report
              </Link>
            )}
          </span>
        )}
      </td>
    </tr>
  );
}

interface ActivityEvent {
  key: string;
  at: Date;
  title: string;
  detail?: string;
  tone: 'done' | 'bad' | '';
}

/** The post's history, newest first, built from its reservations. */
function activity(post: ManagedFoodPost): ActivityEvent[] {
  const unit = post.quantity_unit;
  const events: ActivityEvent[] = [
    {
      key: 'published',
      at: new Date(post.created_at),
      title: 'Post published',
      detail: `${post.quantities.total} ${unit}`,
      tone: 'done',
    },
  ];

  for (const r of post.reservations) {
    const name = r.receiver.display_name;
    events.push({ key: `r${r.reservation_id}`, at: new Date(r.created_at), title: `${name} reserved ${r.quantity}`, tone: 'done' });

    const changed = new Date(r.updated_at);
    const reason = r.cancellation?.reason ?? null;
    switch (r.status) {
      case 'COMPLETED':
        events.push({
          key: `c${r.reservation_id}`,
          at: new Date(r.verified_at ?? r.updated_at),
          title: `${name} collected ${r.quantity}`,
          detail: r.verified_method ? `verified by ${r.verified_method}` : undefined,
          tone: 'done',
        });
        break;
      case 'CANCELLED_BY_RECEIVER':
        events.push({
          key: `x${r.reservation_id}`,
          at: changed,
          title: `${name} cancelled (${r.quantity} released)`,
          detail: reason ? RECEIVER_REASONS[reason] : undefined,
          tone: 'bad',
        });
        break;
      case 'CANCELLED_BY_PROVIDER': {
        const why = [reason ? PROVIDER_REASONS[reason] : null, r.cancellation?.message ? `"${r.cancellation.message}"` : null]
          .filter(Boolean)
          .join(' · ');
        events.push({
          key: `x${r.reservation_id}`,
          at: changed,
          title: `You cancelled ${name}'s reservation`,
          detail: why || undefined,
          tone: 'bad',
        });
        break;
      }
      case 'CANCELLED_BY_POST':
        events.push({ key: `x${r.reservation_id}`, at: changed, title: `${name}'s reservation was cancelled with the post`, tone: 'bad' });
        break;
      case 'CANCELLED_BY_ADMIN':
        events.push({ key: `x${r.reservation_id}`, at: changed, title: `The NeighborBite team cancelled ${name}'s reservation`, tone: 'bad' });
        break;
      case 'EXPIRED':
        events.push({ key: `e${r.reservation_id}`, at: new Date(r.expires_at), title: `${name} didn't collect ${r.quantity}`, tone: '' });
        break;
    }
  }

  if (post.status === 'CANCELLED') {
    const why = [
      postCancelReasonLabel(post.cancellation?.reason ?? null),
      post.cancellation?.message ? `"${post.cancellation.message}"` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    events.push({ key: 'closed', at: new Date(post.updated_at), title: 'Post cancelled', detail: why || undefined, tone: 'bad' });
  } else if (post.status === 'EXPIRED') {
    events.push({
      key: 'closed',
      at: new Date(post.available_until),
      title: 'Post expired',
      detail: `${post.quantities.collected} of ${post.quantities.total} collected`,
      tone: '',
    });
  } else if (post.status === 'COMPLETED') {
    events.push({ key: 'closed', at: new Date(post.updated_at), title: 'Everything collected', tone: 'done' });
  }

  return events.sort((a, b) => b.at.getTime() - a.at.getTime());
}
