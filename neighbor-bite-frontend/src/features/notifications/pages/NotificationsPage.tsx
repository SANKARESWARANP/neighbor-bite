import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Icon, type IconName } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { dayAndTime } from '../../food/utils/time';
import { listNotifications, type NotificationFilter, type NotificationItem } from '../api/notifications.api';
import { useNotifications } from '../context/NotificationsContext';
import '../../reservations/pages/Reservations.scss';
import './NotificationsPage.scss';

const PAGE_SIZE = 20;

const TABS: { value: NotificationFilter; label: string; empty: string }[] = [
  { value: 'all', label: 'All', empty: 'You have no notifications yet.' },
  { value: 'unread', label: 'Unread', empty: "You're all caught up." },
  { value: 'reservations', label: 'Reservations', empty: "Updates about food you've reserved will show up here." },
  { value: 'posts', label: 'My posts', empty: "Updates about food you've shared will show up here." },
  { value: 'account', label: 'Account', empty: 'Security alerts, reviews and reports will show up here.' },
];

type Tone = 'green' | 'blue' | 'amber' | 'violet' | 'red' | 'grey';

const LOOKS: Record<string, { icon: IconName; tone: Tone }> = {
  RESERVATION_CREATED: { icon: 'ticket', tone: 'blue' },
  RESERVATION_CONFIRMED: { icon: 'check-c', tone: 'green' },
  RESERVATION_CANCELLED_BY_RECEIVER: { icon: 'x', tone: 'red' },
  RESERVATION_CANCELLED_BY_PROVIDER: { icon: 'x', tone: 'red' },
  RESERVATION_CANCELLED_BY_ADMIN: { icon: 'x', tone: 'red' },
  YOUR_RESERVATION_CANCELLED_BY_ADMIN: { icon: 'x', tone: 'red' },
  COLLECTION_VERIFIED: { icon: 'check', tone: 'violet' },
  COLLECTION_COMPLETED: { icon: 'check', tone: 'violet' },
  COLLECTION_REMINDER: { icon: 'clock', tone: 'amber' },
  DEADLINE_APPROACHING: { icon: 'clock', tone: 'amber' },
  FOOD_POST_CHANGED: { icon: 'edit', tone: 'amber' },
  FOOD_POST_CANCELLED: { icon: 'x', tone: 'red' },
  FOOD_POST_HIDDEN: { icon: 'eye-off', tone: 'red' },
  FOOD_POST_UNHIDDEN: { icon: 'eye', tone: 'green' },
  FOOD_POST_REMOVED: { icon: 'trash', tone: 'red' },
  SAFETY_ALERT: { icon: 'alert', tone: 'red' },
  REVIEW_RECEIVED: { icon: 'star', tone: 'amber' },
  REPORT_RECEIVED: { icon: 'flag', tone: 'grey' },
  REPORT_UPDATED: { icon: 'flag', tone: 'grey' },
  REPORT_CLOSED: { icon: 'flag', tone: 'grey' },
  REPORT_URGENT: { icon: 'flag', tone: 'red' },
  ACCOUNT_WARNING: { icon: 'alert', tone: 'amber' },
  ACCOUNT_REACTIVATED: { icon: 'user', tone: 'green' },
  PASSWORD_CHANGED: { icon: 'lock', tone: 'grey' },
  NEW_SIGN_IN: { icon: 'device', tone: 'grey' },
};
const DEFAULT_LOOK: { icon: IconName; tone: Tone } = { icon: 'bell', tone: 'grey' };

interface LoadState {
  key: string;
  items: NotificationItem[];
  hasMore: boolean;
  error?: string;
}

export default function NotificationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab = TABS.find((t) => t.value === tabParam) ?? TABS[0];
  const filter = tab.value;

  const { latest, unread, loading, now, isRead, markRead, markAllRead } = useNotifications();
  const [reloads, setReloads] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const key = `${filter}:${reloads}`;
  const current = loaded?.key === key ? loaded : null;

  useEffect(() => {
    const controller = new AbortController();
    const requestKey = `${filter}:${reloads}`;
    listNotifications({ filter, limit: PAGE_SIZE }, controller.signal)
      .then((res) => setLoaded({ key: requestKey, items: res.items, hasMore: res.has_more }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        const { message } = getApiError(error, 'Could not load your notifications.');
        setLoaded({ key: requestKey, items: [], hasMore: false, error: message });
      });
    return () => controller.abort();
  }, [filter, reloads]);

  function openTab(value: NotificationFilter) {
    setSearchParams(value === 'all' ? {} : { tab: value });
    setActionError(null);
  }

  async function loadMore() {
    if (!current) return;
    setLoadingMore(true);
    setActionError(null);
    try {
      const before = current.items.at(-1)?.notification_id;
      const res = await listNotifications({ filter, limit: PAGE_SIZE, before });
      // Ignored if another tab was opened meanwhile.
      setLoaded((prev) =>
        prev?.key === key ? { ...prev, items: [...prev.items, ...res.items], hasMore: res.has_more } : prev,
      );
    } catch (error) {
      setActionError(getApiError(error, 'Could not load more notifications.').message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleMarkAll() {
    setMarkingAll(true);
    setActionError(null);
    try {
      await markAllRead();
    } catch (error) {
      setActionError(getApiError(error, 'Could not mark them as read. Please try again.').message);
    } finally {
      setMarkingAll(false);
    }
  }

  // Ones that arrived after this list was loaded go on top.
  const newestLoaded = current?.items[0]?.notification_id ?? 0;
  const arrived = latest.filter(
    (item) =>
      item.notification_id > newestLoaded && (filter === 'all' || filter === 'unread' || item.category === filter),
  );
  const items = current && !current.error ? [...arrived, ...current.items] : [];
  const visible = filter === 'unread' ? items.filter((item) => !isRead(item)) : items;

  // Everything may have been marked read since the Unread tab was loaded.
  const hasMore = current?.hasMore && !(filter === 'unread' && unread === 0);

  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const isToday = (item: NotificationItem) => new Date(item.created_at).getTime() >= startOfToday;
  const groups = [
    { title: 'Today', items: visible.filter(isToday) },
    { title: 'Earlier', items: visible.filter((item) => !isToday(item)) },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="res-page nt-page">
      <div className="res-head">
        <div>
          <h1>Notifications</h1>
          <p>{loading ? 'Loading…' : unread > 0 ? `${unread} unread` : "You're all caught up"}</p>
        </div>
        <div className="res-actions">
          <Button variant="ghost" size="sm" onClick={handleMarkAll} isLoading={markingAll} disabled={unread === 0}>
            Mark all as read
          </Button>
          <Link to="/settings" className="btn btn-outline btn-sm">
            <Icon name="sliders" size="sm" />
            Preferences
          </Link>
        </div>
      </div>

      <div className="res-tabs" role="tablist" aria-label="Notifications">
        {TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={filter === option.value}
            className={filter === option.value ? 'on' : ''}
            onClick={() => openTab(option.value)}
          >
            {option.label}
            {option.value === 'unread' && unread > 0 && <span className="res-tab-count">{unread}</span>}
          </button>
        ))}
      </div>

      {actionError && (
        <Alert variant="danger" className="res-gap">
          {actionError}
        </Alert>
      )}

      {!current ? (
        <div className="res-skeleton" />
      ) : current.error ? (
        <Alert variant="danger" className="res-gap">
          <div className="res-alert-row">
            <span>{current.error}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.title} className="nt-group">
              <h2>{group.title}</h2>
              <div className="nt-list">
                {group.items.map((item) => (
                  <NotificationRow
                    key={item.notification_id}
                    item={item}
                    read={isRead(item)}
                    now={now}
                    onOpen={() => markRead(item)}
                  />
                ))}
              </div>
            </section>
          ))}

          {visible.length === 0 && !hasMore && (
            <div className="res-empty">
              <div className="res-empty-icon">
                <Icon name="bell" size="lg" />
              </div>
              <h3>{tab.empty}</h3>
            </div>
          )}

          {hasMore && (
            <div className="nt-more">
              <Button variant="outline" size="sm" onClick={loadMore} isLoading={loadingMore}>
                Load more
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface NotificationRowProps {
  item: NotificationItem;
  read: boolean;
  now: number;
  onOpen: () => void;
}

function NotificationRow({ item, read, now, onOpen }: NotificationRowProps) {
  const look = LOOKS[item.type] ?? DEFAULT_LOOK;
  const className = `nt-row${read ? '' : ' is-unread'}`;
  const body = (
    <>
      <span className={`nt-icon ${look.tone}`}>
        <Icon name={look.icon} size="sm" />
      </span>
      <span className="nt-text">
        <b>
          {!read && <span className="sr-only">Unread: </span>}
          {item.title}
        </b>
        <span>{item.message}</span>
        <small>{dayAndTime(new Date(item.created_at), now, true).replace(/^Today /, '')}</small>
      </span>
      {!read && <span className="nt-dot" aria-hidden="true" />}
    </>
  );

  if (item.link) {
    return (
      <Link to={item.link} className={className} onClick={onOpen}>
        {body}
      </Link>
    );
  }
  // Nothing to open: a click only marks it as read.
  return read ? (
    <div className={className}>{body}</div>
  ) : (
    <button type="button" className={className} onClick={onOpen} title="Mark as read">
      {body}
    </button>
  );
}
