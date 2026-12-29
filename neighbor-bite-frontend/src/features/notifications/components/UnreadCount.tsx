import { useNotifications } from '../context/NotificationsContext';

/** The number next to "Notifications" in the sidebar. */
export function UnreadCount() {
  const { unread } = useNotifications();
  if (unread === 0) return null;
  return (
    <span className="user-nav-count">
      {unread > 99 ? '99+' : unread}
      <span className="sr-only"> unread</span>
    </span>
  );
}
