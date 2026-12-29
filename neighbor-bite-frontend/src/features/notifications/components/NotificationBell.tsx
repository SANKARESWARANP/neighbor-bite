import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../../../shared/icons/Icon';
import { timeAgo } from '../../food/utils/time';
import type { NotificationItem } from '../api/notifications.api';
import { useNotifications } from '../context/NotificationsContext';
import './NotificationBell.scss';

interface NotificationBellProps {
  /** The page with every notification. The admin area doesn't have one. */
  allLink?: string;
}

export function NotificationBell({ allLink }: NotificationBellProps) {
  const navigate = useNavigate();
  const { latest, unread, loading, now, refresh, isRead, markRead, markAllRead } = useNotifications();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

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
    if (!open) refresh();
    setOpen(!open);
  }

  function handleItemClick(item: NotificationItem) {
    markRead(item);
    setOpen(false);
    if (item.link) navigate(item.link);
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
              <button type="button" className="nb-bell-clear" onClick={() => markAllRead().catch(refresh)}>
                Mark all read
              </button>
            )}
          </div>

          <div className="nb-bell-list">
            {loading && latest.length === 0 ? (
              <div className="nb-bell-empty">Loading…</div>
            ) : latest.length === 0 ? (
              <div className="nb-bell-empty">You have no notifications yet.</div>
            ) : (
              latest.map((item) => (
                <button
                  key={item.notification_id}
                  type="button"
                  className={`nb-bell-item${isRead(item) ? '' : ' is-unread'}`}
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

          {allLink && (
            <Link to={allLink} className="nb-bell-all" onClick={() => setOpen(false)}>
              See all notifications
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
