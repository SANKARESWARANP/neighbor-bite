import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { QuantityBar } from '../../../shared/common-components/QuantityBar/QuantityBar';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { getMyFoodPosts } from '../api/food.api';
import { CancelPostModal } from '../components/CancelPostModal';
import type { FoodPostTab, MyFoodPost, MyFoodPostList } from '../types/food.types';
import { postCancelReasonLabel } from '../utils/providerCancelReasons';
import { dayAndTime, minutesLeft } from '../utils/time';
// The tabs, list, pager and empty state look the same as on My reservations.
import '../../reservations/pages/Reservations.scss';
import './MyFoodPosts.scss';

const TABS: { value: FoodPostTab; label: string; empty: string }[] = [
  { value: 'active', label: 'Active', empty: "You aren't sharing any food right now." },
  { value: 'completed', label: 'Completed', empty: 'Posts that are fully collected will show up here.' },
  { value: 'cancelled', label: 'Cancelled', empty: 'No cancelled posts.' },
  { value: 'expired', label: 'Expired', empty: 'No expired posts.' },
];

function isTab(value: string | null): value is FoodPostTab {
  return TABS.some((tab) => tab.value === value);
}

interface LoadState {
  key: string;
  list?: MyFoodPostList;
  error?: string;
}

const detailsHref = (post: MyFoodPost) => `/my/posts/${post.food_post_id}`;

export default function MyFoodPostsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: FoodPostTab = isTab(tabParam) ? tabParam : 'active';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const [reloads, setReloads] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [cancelling, setCancelling] = useState<MyFoodPost | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const key = `${tab}:${page}:${reloads}`;
  const loading = loaded?.key !== key;
  const list = loaded?.list;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const requestKey = `${tab}:${page}:${reloads}`;
    getMyFoodPosts(tab, page)
      .then((answer) => {
        if (cancelled) return;
        setLoaded({ key: requestKey, list: answer });
        setNow(Date.now());
      })
      .catch((error) => {
        if (!cancelled) {
          setLoaded({ key: requestKey, error: getApiError(error, 'Could not load your food posts.').message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, page, reloads]);

  function goTo(nextTab: FoodPostTab, nextPage = 1) {
    const params: Record<string, string> = {};
    if (nextTab !== 'active') params.tab = nextTab;
    if (nextPage > 1) params.page = String(nextPage);
    setSearchParams(params);
    setNotice(null);
  }

  // While a tab loads, keep the old list only if it is the same tab.
  const items = list && list.tab === tab ? list.items : null;
  const emptyText = TABS.find((t) => t.value === tab)!.empty;

  return (
    <div className="res-page">
      <div className="res-head">
        <div>
          <h1>My food posts</h1>
          <p>Manage what you've shared, verify pickups and track reservations.</p>
        </div>
        <div className="res-actions">
          <Link to="/app/summary/donations" className="btn btn-ghost btn-sm">
            Donation summary
          </Link>
          <Link to="/post-food" className="btn btn-primary btn-sm">
            <Icon name="plus" size="sm" />
            Post food
          </Link>
        </div>
      </div>

      <div className="res-tabs" role="tablist">
        {TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={tab === option.value}
            className={tab === option.value ? 'on' : ''}
            onClick={() => goTo(option.value)}
          >
            {option.label}
            {list && <span className="res-tab-count">{list.counts[option.value]}</span>}
          </button>
        ))}
      </div>

      {notice && (
        <Alert variant="ok" className="res-gap">
          {notice}
        </Alert>
      )}

      {loaded?.error && !loading && (
        <Alert variant="danger" className="res-gap">
          <div className="res-alert-row">
            <span>{loaded.error}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {!items && loading ? (
        <div className="res-list">
          {[0, 1].map((i) => (
            <div key={i} className="res-skeleton" />
          ))}
        </div>
      ) : items && items.length === 0 ? (
        <div className="res-empty">
          <div className="res-empty-icon">
            <Icon name="box" size="lg" />
          </div>
          <h3>{emptyText}</h3>
          {tab === 'active' && (
            <Link to="/post-food" className="btn btn-primary btn-sm">
              Share some food
            </Link>
          )}
        </div>
      ) : items ? (
        <>
          <div className={`res-list${loading ? ' is-loading' : ''}`}>
            {tab === 'active' ? (
              items.map((post) => (
                <ActivePostCard
                  key={post.food_post_id}
                  post={post}
                  now={now}
                  onCancel={() => {
                    setNotice(null);
                    setCancelling(post);
                  }}
                />
              ))
            ) : tab === 'completed' ? (
              <CompletedTable posts={items} now={now} />
            ) : (
              <div className="res-card res-rows">
                {items.map((post) => (
                  <ClosedRow key={post.food_post_id} post={post} now={now} />
                ))}
              </div>
            )}
          </div>

          {list && list.total_pages > 1 && (
            <div className="res-pager">
              <span>
                Page {list.page} of {list.total_pages}
              </span>
              <div>
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => goTo(tab, page - 1)}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={page >= list.total_pages} onClick={() => goTo(tab, page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      ) : null}

      {cancelling && (
        <CancelPostModal
          post={cancelling}
          onClose={() => setCancelling(null)}
          onCancelled={(result) => {
            setNotice(
              `"${cancelling.title}" was cancelled${
                result.cancelled_reservations > 0
                  ? ` and ${result.cancelled_reservations} reservation${
                      result.cancelled_reservations === 1 ? '' : 's'
                    } with it. The receivers have been notified.`
                  : '.'
              }`,
            );
            setCancelling(null);
            setReloads((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

function ActivePostCard({ post, now, onCancel }: { post: MyFoodPost; now: number; onCancel: () => void }) {
  const href = detailsHref(post);
  const until = new Date(post.available_until);
  const closing = minutesLeft(until, now);
  const { total, available, reserved, collected } = post.quantities;

  return (
    <article className="res-card res-active">
      <Link to={href} className="res-active-img" tabIndex={-1} aria-hidden="true">
        <span className="res-thumb">
          {post.cover_image_url ? <img src={fileUrl(post.cover_image_url)} alt="" /> : <Icon name="image" />}
        </span>
      </Link>
      <div className="res-active-body">
        <div className="res-row-between">
          <h3 className="res-title">
            <VegMark isVeg={post.is_vegetarian} />
            <Link to={href}>{post.title}</Link>
          </h3>
          <span className="mfp-badges">
            {post.moderation === 'HIDDEN' && <span className="mfp-mod">Hidden for review</span>}
            <StatusBadge status={post.status} />
          </span>
        </div>
        <div className="res-meta">
          {post.category && <span>{post.category.name}</span>}
          <span>Posted {dayAndTime(new Date(post.created_at), now, true)}</span>
          <span className="mfp-deadline">
            Collect by {dayAndTime(until, now, true)}
            {closing && ` (${closing})`}
          </span>
        </div>
        <div>
          <QuantityBar
            total={total}
            available={available}
            reserved={reserved}
            collected={collected}
            unit={post.quantity_unit}
          />
          <div className="mfp-legend">
            <span>
              <i className="dot dot-available" />
              {available} available
            </span>
            <span>
              <i className="dot dot-reserved" />
              {reserved} reserved
            </span>
            <span>
              <i className="dot dot-collected" />
              {collected} collected
            </span>
            <span className="mfp-legend-total">
              of {total} {post.quantity_unit}
            </span>
          </div>
        </div>
        <div className="res-actions">
          {post.pending_pickups > 0 && (
            <Link to="/my/verify" className="btn btn-primary btn-sm">
              <Icon name="scan" size="sm" />
              Verify pickup ({post.pending_pickups} pending)
            </Link>
          )}
          <Link to={href} className="btn btn-outline btn-sm">
            View details
          </Link>
          {post.can_edit && (
            <Link to={`/my/posts/${post.food_post_id}/edit`} className="btn btn-ghost btn-sm">
              <Icon name="edit" size="sm" />
              Edit
            </Link>
          )}
          {post.can_cancel && (
            <Button variant="danger-outline" size="sm" className="res-push" onClick={onCancel}>
              Cancel post
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

function CompletedTable({ posts, now }: { posts: MyFoodPost[]; now: number }) {
  return (
    <div className="res-card mfp-table-card">
      <div className="mfp-table-wrap">
        <table className="mfp-table">
          <thead>
            <tr>
              <th>Food</th>
              <th>Posted</th>
              <th className="num">Qty</th>
              <th className="num">Collected</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {posts.map((post) => (
              <tr key={post.food_post_id}>
                <td>
                  <span className="mfp-food">
                    <VegMark isVeg={post.is_vegetarian} />
                    {post.title}
                  </span>
                </td>
                <td>{dayAndTime(new Date(post.created_at), now)}</td>
                <td className="num">
                  {post.quantities.total} {post.quantity_unit}
                </td>
                <td className="num">{post.quantities.collected}</td>
                <td>
                  <StatusBadge status={post.status} />
                </td>
                <td className="right">
                  <Link to={detailsHref(post)} className="btn btn-ghost btn-xs">
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ClosedRow({ post, now }: { post: MyFoodPost; now: number }) {
  const cancelled = post.status === 'CANCELLED';
  const { total, collected } = post.quantities;
  const reason = cancelled ? postCancelReasonLabel(post.cancellation?.reason ?? null) : null;
  const detail = cancelled
    ? [
        `Cancelled ${dayAndTime(new Date(post.updated_at), now, true)}`,
        reason && `Reason: ${reason}`,
        post.cancelled_reservations > 0 &&
          `${post.cancelled_reservations} reservation${post.cancelled_reservations === 1 ? '' : 's'} auto-cancelled`,
      ]
        .filter(Boolean)
        .join(' · ')
    : `Expired ${dayAndTime(new Date(post.available_until), now, true)} · ${collected} of ${total} collected`;

  return (
    <Link to={detailsHref(post)} className="res-row">
      <span className={`res-row-icon ${cancelled ? 'bad' : 'muted'}`}>
        <Icon name={cancelled ? 'x' : 'clock'} size="sm" />
      </span>
      <span className="res-row-text">
        <b>
          {post.title} · {total} {post.quantity_unit}
        </b>
        <small>{detail}</small>
      </span>
      <StatusBadge status={post.status} />
    </Link>
  );
}
