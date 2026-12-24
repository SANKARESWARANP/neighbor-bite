import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/context/AuthContext';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { QuantityBar } from '../../../shared/common-components/QuantityBar/QuantityBar';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon, type IconName } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { listFoods } from '../../food/api/food.api';
import { FoodCard } from '../../food/components/FoodCard';
import type { FeedItem } from '../../food/types/food.types';
import { loadCoords } from '../../food/utils/deviceLocation';
import { dayAndTime, timeAgo, timeLeft } from '../../food/utils/time';
import type { ReservationSummary } from '../../reservations/types/reservation.types';
import { mapsUrl } from '../../reservations/utils/reservationText';
import { getDashboardSummary } from '../api/dashboard.api';
import { PickupsChart } from '../components/PickupsChart';
import type { DashboardSummary } from '../types/dashboard.types';
// Cards, rows and tags are shared with the reservation pages; food cards use the Find food grid.
import '../../reservations/pages/Reservations.scss';
import '../../food/pages/FindFoodPage.scss';
import './Dashboard.scss';

interface Loaded {
  summary: DashboardSummary;
  nearYou: FeedItem[];
  recent: FeedItem[];
}

function greeting(now: number) {
  const hour = new Date(now).getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// /app: the home screen after login. Sums up both roles: what you can pick up,
// and what you are giving away.
export default function DashboardPage() {
  const { user } = useAuth();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // The location chosen on Find food (this tab only), else the saved address.
    const coords = loadCoords();
    const where = coords ? { latitude: coords.latitude, longitude: coords.longitude } : {};
    Promise.all([
      getDashboardSummary(coords),
      listFoods({ ...where, sort: 'nearest', limit: 3 }),
      listFoods({ ...where, sort: 'recent', limit: 4 }),
    ])
      .then(([summary, nearYou, recent]) => {
        if (cancelled) return;
        setLoaded({ summary, nearYou: nearYou.items, recent: recent.items });
        setError(null);
        setNow(Date.now());
      })
      .catch((err) => {
        if (!cancelled) setError(getApiError(err, 'Could not load your dashboard.').message);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const firstName = (user?.display_name ?? '').split(' ')[0];
  const today = new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });

  return (
    <div className="dash-page">
      <div className="dash-head">
        <div>
          <h1>
            {greeting(now)}
            {firstName && `, ${firstName}`}
          </h1>
          <p>
            {today}
            {loaded && <NearbyLine summary={loaded.summary} />}
          </p>
        </div>
        <Link to="/post-food" className="btn btn-primary btn-sm">
          <Icon name="plus" size="sm" />
          Post food
        </Link>
      </div>

      {error && (
        <Alert variant="danger" className="dash-gap">
          <div className="res-alert-row">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {!loaded ? (
        !error && (
          <div aria-busy="true">
            <div className="dash-kpis">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="dash-skeleton short" />
              ))}
            </div>
            <div className="dash-skeleton" />
          </div>
        )
      ) : (
        <Content loaded={loaded} now={now} />
      )}
    </div>
  );
}

function NearbyLine({ summary }: { summary: DashboardSummary }) {
  const { nearby } = summary;
  if (nearby.radius_km === null) {
    return (
      <>
        {' · '}
        <Link to="/profile" className="dash-link">
          Add a saved address with a location
        </Link>{' '}
        to see food near you
      </>
    );
  }
  return (
    <>
      {' · '}
      <b className="dash-green">{plural(nearby.posts, 'food post')}</b> you can reserve within {nearby.radius_km} km
      {nearby.origin?.source === 'address' && nearby.origin.label ? ` of ${nearby.origin.label}` : ' of you'}
    </>
  );
}

function Content({ loaded, now }: { loaded: Loaded; now: number }) {
  const { summary, nearYou, recent } = loaded;
  const next = summary.reservations.next;

  return (
    <>
      <div className="dash-kpis">
        <Kpi
          to="/feed"
          icon="pin"
          tone="green"
          label="Food available nearby"
          value={summary.nearby.posts}
          unit={summary.nearby.posts === 1 ? 'post' : 'posts'}
          detail={
            summary.nearby.radius_km === null
              ? 'Set a location to see nearby food'
              : `${summary.nearby.units} items within ${summary.nearby.radius_km} km`
          }
        />
        <Kpi
          to="/my/posts"
          icon="box"
          tone="amber"
          label="My active posts"
          value={summary.my_posts.active}
          detail={
            summary.my_posts.active === 0
              ? 'Nothing shared right now'
              : `${plural(summary.my_posts.pending_pickups, 'pickup')} pending`
          }
        />
        <Kpi
          to="/my/reservations"
          icon="ticket"
          tone="blue"
          label="My active reservations"
          value={summary.reservations.active}
          detail={next ? `Collect by ${dayAndTime(new Date(next.expires_at), now, true)}` : 'None right now'}
          warn={Boolean(next)}
        />
        <Kpi
          to="/app/summary/donations"
          icon="check-c"
          tone="violet"
          label="Completed donations"
          value={summary.donations.pickups}
          detail={
            summary.donations.pickups_this_month > 0
              ? `+${summary.donations.pickups_this_month} this month`
              : 'None yet this month'
          }
        />
      </div>

      {summary.is_new && (
        <section className="res-card dash-welcome">
          <div className="res-empty-icon">
            <Icon name="leaf" size="lg" />
          </div>
          <div>
            <h2>Welcome to NeighborBite</h2>
            <p>Share food you won't finish, or pick up what your neighbours are giving away.</p>
          </div>
          <div className="res-actions">
            <Link to="/post-food" className="btn btn-primary btn-sm">
              Post your first food
            </Link>
            <Link to="/feed" className="btn btn-outline btn-sm">
              Browse food
            </Link>
          </div>
        </section>
      )}

      <div className="dash-split">
        <div className="dash-main">
          <section className="res-card">
            <div className="res-card-head">
              <h2>
                <Icon name="pin" size="sm" />
                Near you
              </h2>
              <Link to="/feed" className="dash-more">
                See all
              </Link>
            </div>
            {nearYou.length === 0 ? (
              <p className="dash-none">No food to reserve near you right now. Check back later.</p>
            ) : (
              <div className="feed-grid dash-cards">
                {nearYou.map((item) => (
                  <FoodCard key={item.food_post_id} item={item} now={now} />
                ))}
              </div>
            )}
          </section>

          <section className="res-card dash-flush">
            <div className="res-card-head dash-pad">
              <h2>Recently added</h2>
              <Link to="/feed?sort=recent" className="dash-more">
                View all
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="dash-none dash-pad">Nothing new nearby yet.</p>
            ) : (
              <div className="dash-rows">
                {recent.map((item) => (
                  <RecentRow key={item.food_post_id} item={item} now={now} />
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="dash-side">
          {next ? (
            <ReservationCard reservation={next} now={now} />
          ) : (
            <section className="res-card dash-cta">
              <h2>
                <Icon name="ticket" size="sm" />
                No active reservation
              </h2>
              <p>Reserve food nearby and collect it with a pickup code.</p>
              <div className="res-actions">
                <Link to="/feed" className="btn btn-outline btn-sm">
                  <Icon name="search" size="sm" />
                  Find food
                </Link>
                <Link to="/app/summary/collections" className="dash-more">
                  Collection summary
                </Link>
              </div>
            </section>
          )}

          <section className="res-card">
            <div className="res-card-head">
              <h2>My active posts</h2>
              <Link to="/my/posts" className="dash-more">
                Manage
              </Link>
            </div>
            {summary.my_posts.items.length === 0 ? (
              <div className="dash-cta-body">
                <p className="dash-none">You aren't sharing anything right now.</p>
                <Link to="/post-food" className="btn btn-outline btn-sm">
                  <Icon name="plus" size="sm" />
                  Share food
                </Link>
              </div>
            ) : (
              <div className="dash-posts">
                {summary.my_posts.items.map((post) => (
                  <Link key={post.food_post_id} to={`/my/posts/${post.food_post_id}`} className="dash-post">
                    <span className="res-row-between">
                      <b>{post.title}</b>
                      <StatusBadge status={post.status} />
                    </span>
                    <QuantityBar
                      total={post.quantities.total}
                      available={post.quantities.available}
                      reserved={post.quantities.reserved}
                      collected={post.quantities.collected}
                      unit={post.quantity_unit}
                    />
                    <span className="dash-post-meta">
                      <span>
                        {post.quantities.reserved} reserved · {plural(post.pending_pickups, 'pickup')} pending
                      </span>
                      <span>until {dayAndTime(new Date(post.available_until), now, true)}</span>
                    </span>
                  </Link>
                ))}
                {summary.my_posts.active > summary.my_posts.items.length && (
                  <Link to="/my/posts" className="dash-link dash-small">
                    + {summary.my_posts.active - summary.my_posts.items.length} more
                  </Link>
                )}
                {summary.my_posts.pending_pickups > 0 && (
                  <Link to="/my/verify" className="btn btn-soft btn-sm dash-block">
                    <Icon name="scan" size="sm" />
                    Verify a pickup
                  </Link>
                )}
              </div>
            )}
          </section>

          <section className="res-card">
            <div className="res-card-head">
              <h2>Pickups from your posts · last 7 days</h2>
              <Link to="/app/summary/donations" className="dash-more">
                Details
              </Link>
            </div>
            <PickupsChart recent={summary.donations.recent} now={now} />
          </section>
        </aside>
      </div>
    </>
  );
}

function Kpi(props: {
  to: string;
  icon: IconName;
  tone: 'green' | 'amber' | 'blue' | 'violet';
  label: string;
  value: number;
  unit?: string;
  detail: string;
  warn?: boolean;
}) {
  return (
    <Link to={props.to} className="dash-kpi">
      <span className="dash-kpi-label">
        <span className={`dash-kpi-icon ${props.tone}`}>
          <Icon name={props.icon} size="sm" />
        </span>
        {props.label}
      </span>
      <span className="dash-kpi-value">
        {props.value}
        {props.unit && <small>{props.unit}</small>}
      </span>
      <span className={`dash-kpi-detail${props.warn ? ' warn' : ''}`}>{props.detail}</span>
    </Link>
  );
}

function ReservationCard({ reservation, now }: { reservation: ReservationSummary; now: number }) {
  const left = timeLeft(new Date(reservation.expires_at), now);
  const directions = mapsUrl(reservation.pickup);
  const href = `/my/reservations/${reservation.reservation_id}`;
  return (
    <section className="res-card res-code">
      <div className="res-card-head">
        <h2>
          <Icon name="ticket" size="sm" />
          Active reservation
        </h2>
        <StatusBadge status={reservation.status} />
      </div>
      <div className="dash-res">
        <span className="res-thumb small">
          {reservation.food.cover_image_url ? (
            <img src={fileUrl(reservation.food.cover_image_url)} alt="" />
          ) : (
            <Icon name="image" />
          )}
        </span>
        <div>
          <b>
            {reservation.food.title} · {reservation.quantity} {reservation.food.quantity_unit}
          </b>
          <small>
            {reservation.provider.display_name}
            {reservation.pickup.city && ` · ${reservation.pickup.city}`}
          </small>
        </div>
      </div>
      <div className="res-row-between dash-gap-sm">
        <span className="res-muted-inline">Collect before {dayAndTime(new Date(reservation.expires_at), now, true)}</span>
        {left && (
          <span className="res-countdown">
            <Icon name="clock" size="sm" />
            {left}
          </span>
        )}
      </div>
      <div className="res-actions">
        <Link to={href} className="btn btn-primary btn-sm dash-grow">
          <Icon name="qr" size="sm" />
          Show OTP / QR
        </Link>
        {directions && (
          <a href={directions} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
            <Icon name="pin" size="sm" />
            Directions
          </a>
        )}
      </div>
    </section>
  );
}

function RecentRow({ item, now }: { item: FeedItem; now: number }) {
  return (
    <Link to={`/food/${item.food_post_id}`} className="res-row">
      <span className="res-thumb small">
        {item.cover_image_url ? <img src={fileUrl(item.cover_image_url)} alt="" loading="lazy" /> : <Icon name="image" />}
      </span>
      <span className="res-row-text">
        <b className="dash-row-title">
          <VegMark isVeg={item.is_vegetarian} />
          {item.title}
        </b>
        <small>
          {item.is_mine ? 'You' : item.provider.display_name}
          {item.distance_km !== null && ` · ${item.distance_km} km`} · {timeAgo(new Date(item.created_at), now)}
        </small>
      </span>
      <span className="dash-row-qty">
        {item.available_quantity > 0 ? `${item.available_quantity} ${item.quantity_unit} left` : 'Fully reserved'}
      </span>
    </Link>
  );
}
