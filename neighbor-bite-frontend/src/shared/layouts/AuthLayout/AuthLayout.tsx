import { Outlet } from 'react-router-dom';
import { Logo } from '../../common-components/Logo/Logo';
import { Icon } from '../../icons/Icon';
import './AuthLayout.scss';

const POINTS = [
  'Share surplus food in under a minute',
  'Reserve instantly, with no over-booking',
  'Collect securely with an OTP or QR code',
];


// Split screen used by login, register, forgot password and reset password:
// a brand panel on the left and the form on the right. Below 900px only the
// form shows, with a small logo above it.
export default function AuthLayout() {
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <Logo />
        <div>
          <h2>
            Good food should <span>feed people</span>, not bins.
          </h2>
          <ul className="auth-points">
            {POINTS.map((point) => (
              <li key={point}>
                <Icon name="check-c" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="auth-brand-foot">
          Always check food before eating it. AI suggestions are not proof that food is safe.
        </p>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-mobile-logo">
            <Logo />
          </div>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
