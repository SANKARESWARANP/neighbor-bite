import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../features/auth/context/AuthContext';
import { useConfig } from '../../config/ConfigContext';
import { Alert } from '../../common-components/Alert/Alert';
import { Avatar } from '../../common-components/Avatar/Avatar';
import { Logo } from '../../common-components/Logo/Logo';
import { NotificationBell } from '../../../features/notifications/components/NotificationBell';
import NotificationsProvider from '../../../features/notifications/context/NotificationsProvider';
import { Icon, type IconName } from '../../icons/Icon';
// Same frame as the user app; only the links differ.
import '../UserLayout/UserLayout.scss';
import './AdminLayout.scss';

interface NavItem {
  to: string;
  icon: IconName;
  label: string;
  end?: boolean;
  /** Left out of the phone tab bar, which has no room for every page; the Overview page links to them. */
  notOnPhones?: boolean;
}

// Grouped like the user app. The other admin screens are added as they're built.
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Dashboard',
    items: [{ to: '/admin', icon: 'home', label: 'Overview', end: true }],
  },
  {
    title: 'Moderation',
    items: [
      { to: '/admin/reports', icon: 'flag', label: 'Reports' },
      { to: '/admin/food-posts', icon: 'box', label: 'Food posts' },
      { to: '/admin/reservations', icon: 'ticket', label: 'Reservations', notOnPhones: true },
      { to: '/admin/users', icon: 'user', label: 'Users' },
    ],
  },
  {
    title: 'Catalogue',
    items: [{ to: '/admin/categories', icon: 'tag', label: 'Categories' }],
  },
  {
    title: 'System',
    items: [
      { to: '/admin/settings', icon: 'sliders', label: 'Settings', notOnPhones: true },
      { to: '/admin/audit-logs', icon: 'file', label: 'Audit logs', notOnPhones: true },
    ],
  },
];
const PHONE_NAV = NAV_GROUPS.flatMap((group) => group.items).filter((item) => !item.notOnPhones);

/** "Find food" → "find-food", for element ids. */
const slug = (text: string) => text.toLowerCase().replace(/\s+/g, '-');

export default function AdminLayout() {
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
      <div className="user-shell admin-shell">
        <aside className="user-side">
          <div className="admin-brand">
            <Logo to="/admin" />
            <span className="admin-tag">Admin</span>
          </div>

          <nav className="user-nav" aria-label="Admin">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="user-nav-group" role="group" aria-labelledby={`admin-nav-${slug(group.title)}`}>
                <h6 id={`admin-nav-${slug(group.title)}`}>{group.title}</h6>
                {group.items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className="user-nav-link" title={item.label}>
                    <Icon name={item.icon} />
                    <span className="user-nav-label">{item.label}</span>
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
          <header className="user-top">
            <span className="user-top-logo">
              <Logo to="/admin" />
            </span>
            <span className="user-top-space" />
            <span className="admin-tag">Admin</span>
            <NotificationBell />
          </header>

          <main className="user-content">
            {config.maintenance && (
              <Alert variant="warn" className="user-notice">
                Maintenance mode is on: users can only look around and finish pickups.{' '}
                <Link to="/admin/settings">Settings</Link>
              </Alert>
            )}
            <Outlet />
          </main>

          <nav className="user-tabbar" aria-label="Admin">
            {PHONE_NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end}>
                <Icon name={item.icon} />
                {item.label}
              </NavLink>
            ))}
            <button type="button" onClick={handleLogout}>
              <Icon name="logout" />
              Log out
            </button>
          </nav>
        </div>
      </div>
    </NotificationsProvider>
  );
}
