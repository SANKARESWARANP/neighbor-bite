import { createContext, useContext } from 'react';
import type { NotificationItem } from '../api/notifications.api';

export interface NotificationsContextValue {
  /** The newest notifications, checked again every 30 seconds. */
  latest: NotificationItem[];
  unread: number;
  /** True until the first check finishes. */
  loading: boolean;
  /** The time of the last check, for "5 min ago" texts. */
  now: number;
  refresh: () => void;
  isRead: (item: NotificationItem) => boolean;
  markRead: (item: NotificationItem) => void;
  /** Rejects if the server couldn't be reached. */
  markAllRead: () => Promise<void>;
}

export const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function useNotifications(): NotificationsContextValue {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error('useNotifications must be used inside <NotificationsProvider>');
  }
  return context;
}
