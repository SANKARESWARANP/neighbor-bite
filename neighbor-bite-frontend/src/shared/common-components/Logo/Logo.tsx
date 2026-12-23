import { Link } from 'react-router-dom';
import { Icon } from '../../icons/Icon';
import './Logo.scss';

interface LogoProps {
  /** Where clicking the logo goes. */
  to?: string;
}

export function Logo({ to = '/' }: LogoProps) {
  return (
    <Link to={to} className="brand-logo" aria-label="NeighborBite home">
      <span className="brand-logo-mark">
        <Icon name="leaf" />
      </span>
      <span className="brand-logo-text">
        Neighbor<b>Bite</b>
      </span>
    </Link>
  );
}

export default Logo;
