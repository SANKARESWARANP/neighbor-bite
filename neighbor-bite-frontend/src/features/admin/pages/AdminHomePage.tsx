import { Link } from 'react-router-dom';
import { Icon } from '../../../shared/icons/Icon';
import '../../reservations/pages/Reservations.scss';

// /admin: a starting point until the admin dashboard (A01) is built.
export default function AdminHomePage() {
  return (
    <div className="res-page">
      <div className="res-head">
        <div>
          <h1>Admin console</h1>
          <p>The dashboard with platform numbers comes later. For now, start here:</p>
        </div>
      </div>
      <Link to="/admin/users" className="res-card res-row">
        <span className="res-row-icon done">
          <Icon name="user" size="sm" />
        </span>
        <span className="res-row-text">
          <b>Users</b>
          <small>Search accounts, review automatic flags, and warn, suspend or reactivate users</small>
        </span>
        <Icon name="right" size="sm" />
      </Link>
      <Link to="/admin/reports" className="res-card res-row res-gap-top">
        <span className="res-row-icon done">
          <Icon name="flag" size="sm" />
        </span>
        <span className="res-row-text">
          <b>Reports</b>
          <small>Work through reports about food, users and reviews: urgent first</small>
        </span>
        <Icon name="right" size="sm" />
      </Link>
      <Link to="/admin/food-posts" className="res-card res-row res-gap-top">
        <span className="res-row-icon done">
          <Icon name="box" size="sm" />
        </span>
        <span className="res-row-text">
          <b>Food posts</b>
          <small>Review flagged and reported posts, hide them while you check, or remove unsafe food</small>
        </span>
        <Icon name="right" size="sm" />
      </Link>
      <Link to="/admin/categories" className="res-card res-row res-gap-top">
        <span className="res-row-icon done">
          <Icon name="tag" size="sm" />
        </span>
        <span className="res-row-text">
          <b>Food categories</b>
          <small>Add, rename, reorder or deactivate categories, and set each one's shelf-life limit</small>
        </span>
        <Icon name="right" size="sm" />
      </Link>
    </div>
  );
}
