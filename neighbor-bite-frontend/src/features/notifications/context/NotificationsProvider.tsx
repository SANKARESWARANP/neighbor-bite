import { useEffect, useState, type ReactNode } from 'react';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../api/notifications.api';
import { NotificationsContext } from './NotificationsContext';

/** Shared by the bell, the sidebar count and the Notifications page, so they always agree. */
export default function NotificationsProvider({ children }: { children: ReactNode }) {
  const [latest, setLatest] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [refreshTick, setRefreshTick] = useState(0);
  // Read since they were loaded: single ones, and everything up to an id.
  const [readIds, setReadIds] = useState<ReadonlySet<number>>(() => new Set());
  const [readUpTo, setReadUpTo] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listNotifications({ limit: 25 }, controller.signal)
      .then((res) => {
        setLatest(res.items);
        setUnread(res.unread_count);
        setNow(Date.now());
      })
      .catch(() => {
        // Silent background check; don't disrupt navigation if offline.
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refreshTick]);

  useEffect(() => {
    const timer = setInterval(() => setRefreshTick((t) => t + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  function refresh() {
    setRefreshTick((t) => t + 1);
  }

  function isRead(item: NotificationItem) {
    return item.read_at !== null || item.notification_id <= readUpTo || readIds.has(item.notification_id);
  }

  function markRead(item: NotificationItem) {
    if (isRead(item)) return;
    const id = item.notification_id;
    setReadIds((prev) => new Set(prev).add(id));
    setUnread((u) => Math.max(0, u - 1));
    markNotificationRead(id)
      .catch(() => {
        setReadIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      })
      .finally(refresh);
  }

  async function markAllRead() {
    const newest = await markAllNotificationsRead();
    setReadUpTo(newest);
    setUnread(0);
    refresh();
  }

  return (
    <NotificationsContext.Provider value={{ latest, unread, loading, now, refresh, isRead, markRead, markAllRead }}>
      {children}
    </NotificationsContext.Provider>
  );
}
