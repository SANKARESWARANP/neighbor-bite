import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../../shared/icons/Icon';
import { timeAgo } from '../../food/utils/time';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../api/notifications.api';
import './NotificationBell.scss';

export function NotificationBell() {
  const navigate = useNavigate();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    listNotifications(25, controller.signal)
      .then((res) => {
        setItems(res.items);
        setUnread(res.unread_count);
        setNow(Date.now());
      })
      .catch(() => {
        // Silent background poll; don't disrupt navigation if offline.
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [refreshTick]);

  useEffect(() => {
    const timer = setInterval(() => setRefreshTick((t) => t + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function toggleOpen() {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setLoading(items.length === 0);
        setRefreshTick((t) => t + 1);
      }
      return next;
    });
  }

  async function handleItemClick(item: NotificationItem) {
    if (!item.read_at) {
      setItems((prev) =>
        prev.map((n) => (n.notification_id === item.notification_id ? { ...n, read_at: new Date().toISOString() } : n)),
      );
      setUnread((u) => Math.max(0, u - 1));
      markNotificationRead(item.notification_id).catch(() => {});
    }

    setOpen(false);
    if (item.related_reservation_id) {
      navigate(`/my/reservations/${item.related_reservation_id}`);
    } else if (item.related_food_post_id) {
      navigate(`/food/${item.related_food_post_id}`);
    }
  }

  async function handleMarkAllRead() {
    if (unread === 0) return;
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    setUnread(0);
    try {
      await markAllNotificationsRead();
    } catch {
      setRefreshTick((t) => t + 1);
    }
  }

  return (
    <div className="nb-bell-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`nb-bell-btn${open ? ' is-open' : ''}`}
        onClick={toggleOpen}
        aria-label={unread > 0 ? `Notifications (${unread} unread)` : 'Notifications'}
        aria-expanded={open}
        title="Notifications"
      >
        <Icon name="bell" />
        {unread > 0 && <span className="nb-bell-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="nb-bell-panel" role="dialog" aria-label="Notifications">
          <div className="nb-bell-head">
            <b>Notifications</b>
            {unread > 0 && (
              <button type="button" className="nb-bell-clear" onClick={handleMarkAllRead}>
                Mark all read
              </button>
            )}
          </div>

          <div className="nb-bell-list">
            {loading && items.length === 0 ? (
              <div className="nb-bell-empty">Loading…</div>
            ) : items.length === 0 ? (
              <div className="nb-bell-empty">You have no notifications yet.</div>
            ) : (
              items.map((item) => (
                <button
                  key={item.notification_id}
                  type="button"
                  className={`nb-bell-item${item.read_at ? '' : ' is-unread'}`}
                  onClick={() => handleItemClick(item)}
                >
                  <span className="nb-bell-dot" aria-hidden="true" />
                  <span className="nb-bell-body">
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small>{timeAgo(new Date(item.created_at), now)}</small>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
