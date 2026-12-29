import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../features/auth/context/AuthContext';
import { useConfig } from '../../config/ConfigContext';
import { Alert } from '../../common-components/Alert/Alert';
import { Avatar } from '../../common-components/Avatar/Avatar';
import { Logo } from '../../common-components/Logo/Logo';
import { NotificationBell } from '../../../features/notifications/components/NotificationBell';
import { UnreadCount } from '../../../features/notifications/components/UnreadCount';
import NotificationsProvider from '../../../features/notifications/context/NotificationsProvider';
import { Icon, type IconName } from '../../icons/Icon';
import './UserLayout.scss';

interface NavItem {
  to: string;
  icon: IconName;
  label: string;
  // Highlight only on this exact path, not on pages below it.
  end?: boolean;
}

// Grouped by what people come to do. Titles hide on tablets (icons only);
// a thin line still separates the groups there.
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Dashboard',
    items: [
      { to: '/app', icon: 'home', label: 'Overview', end: true },
      { to: '/app/summary/donations', icon: 'chart', label: 'Donation summary' },
      { to: '/app/summary/collections', icon: 'bag', label: 'Collection summary' },
    ],
  },
  {
    title: 'Find food',
    items: [
      { to: '/feed', icon: 'search', label: 'Browse food', end: true },
      { to: '/feed/map', icon: 'map', label: 'Map view' },
    ],
  },
  {
    title: 'Share food',
    items: [
      { to: '/post-food', icon: 'plus', label: 'Post food' },
      { to: '/my/posts', icon: 'box', label: 'My food posts' },
      { to: '/my/verify', icon: 'scan', label: 'Verify pickup' },
    ],
  },
  {
    title: 'Pickups',
    items: [{ to: '/my/reservations', icon: 'ticket', label: 'My reservations' }],
  },
  {
    title: 'Community',
    items: [
      { to: '/reviews', icon: 'star', label: 'Reviews' },
      { to: '/assistant', icon: 'sparkles', label: 'AI Assistant' },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: '/notifications', icon: 'bell', label: 'Notifications' },
      { to: '/profile', icon: 'user', label: 'Profile' },
      { to: '/settings', icon: 'sliders', label: 'Settings' },
    ],
  },
];

// - tablet (up to 1000px): the sidebar shows icons only
// - mobile (up to 640px): no sidebar; tabs at the bottom instead
/** "Find food" → "find-food", for element ids. */
const slug = (text: string) => text.toLowerCase().replace(/\s+/g, '-');

export default function UserLayout() {
  const { user, logout } = useAuth();
  const { config } = useConfig();
  const navigate = useNavigate();
  const name = user?.display_name ?? '';

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <NotificationsProvider>
      <div className="user-shell">
        {/* ----- Sidebar ----- */}
        <aside className="user-side">
          <Logo to="/app" />

          <nav className="user-nav" aria-label="Main">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="user-nav-group" role="group" aria-labelledby={`nav-${slug(group.title)}`}>
                <h6 id={`nav-${slug(group.title)}`}>{group.title}</h6>
                {group.items.filter((item) => item.to !== '/assistant' || config.ai.assistant).map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className="user-nav-link" title={item.label}>
                    <Icon name={item.icon} />
                    <span className="user-nav-label">{item.label}</span>
                    {item.to === '/notifications' && <UnreadCount />}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          <div className="user-side-user">
            <Avatar name={name} src={user?.avatar_url} size="sm" />
            <div className="user-side-name">
              <b>{name}</b>
              <small>{user?.email}</small>
            </div>
            <button type="button" className="user-logout" onClick={handleLogout} title="Log out" aria-label="Log out">
              <Icon name="logout" size="sm" />
            </button>
          </div>
        </aside>

        <div className="user-main">
          {/* ----- Top bar ----- */}
          <header className="user-top">
            <span className="user-top-logo">
              <Logo to="/app" />
            </span>
            <span className="user-top-space" />
            <Link to="/post-food" className="user-top-post">
              <Icon name="plus" />
              Post food
            </Link>
            <NotificationBell allLink="/notifications" />
            <Link to="/profile" title="Profile" className="user-top-avatar">
              <Avatar name={name} src={user?.avatar_url} />
            </Link>
          </header>

          {/* ----- The current page ----- */}
          <main className="user-content">
            {config.maintenance && (
              <Alert variant="warn" className="user-notice">
                NeighborBite is being updated. You can look around and finish pickups you've booked, but you can't post,
                reserve or change anything right now.
              </Alert>
            )}
            <Outlet />
          </main>

          {/* ----- Mobile bottom tabs ----- */}
          <nav className="user-tabbar" aria-label="Main">
            <NavLink to="/feed">
              <Icon name="search" />
              Find
            </NavLink>
            <NavLink to="/my/reservations">
              <Icon name="ticket" />
              Reserved
            </NavLink>
            <NavLink to="/post-food" aria-label="Post food">
              <span className="user-fab">
                <Icon name="plus" size="lg" />
              </span>
            </NavLink>
            <NavLink to="/my/verify">
              <Icon name="scan" />
              Verify
            </NavLink>
            <NavLink to="/settings">
              <Icon name="sliders" />
              Settings
            </NavLink>
          </nav>
        </div>
      </div>
    </NotificationsProvider>
  );
}
