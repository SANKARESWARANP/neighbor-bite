import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../features/auth/context/AuthContext';
import { Avatar } from '../../common-components/Avatar/Avatar';
import { Logo } from '../../common-components/Logo/Logo';
import { Icon, type IconName } from '../../icons/Icon';
import './UserLayout.scss';

interface NavItem {
  to: string;
  icon: IconName;
  label: string;
}

const NAV_GROUPS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/feed', icon: 'search', label: 'Find food' },
      { to: '/post-food', icon: 'plus', label: 'Post food' },
      { to: '/my/reservations', icon: 'ticket', label: 'My reservations' },
      { to: '/my/verify', icon: 'scan', label: 'Verify pickup' },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: '/profile', icon: 'user', label: 'Profile' },
      { to: '/settings', icon: 'sliders', label: 'Settings' },
    ],
  },
];

// - tablet (up to 1000px): the sidebar shows icons only
// - mobile (up to 640px): no sidebar; tabs at the bottom instead
export default function UserLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const name = user?.display_name ?? '';

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="user-shell">
      {/* ----- Sidebar ----- */}
      <aside className="user-side">
        <Logo to="/feed" />

        <nav className="user-nav" aria-label="Main">
          {NAV_GROUPS.map((group, index) => (
            <div key={group.title ?? index}>
              {group.title && <h6>{group.title}</h6>}
              {group.items.map((item) => (
                <NavLink key={item.to} to={item.to} className="user-nav-link" title={item.label}>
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
        {/* ----- Top bar ----- */}
        <header className="user-top">
          <span className="user-top-logo">
            <Logo to="/feed" />
          </span>
          <span className="user-top-space" />
          <Link to="/post-food" className="user-top-post">
            <Icon name="plus" />
            Post food
          </Link>
          <Link to="/profile" title="Profile" className="user-top-avatar">
            <Avatar name={name} src={user?.avatar_url} />
          </Link>
        </header>

        {/* ----- The current page ----- */}
        <main className="user-content">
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
  );
}
