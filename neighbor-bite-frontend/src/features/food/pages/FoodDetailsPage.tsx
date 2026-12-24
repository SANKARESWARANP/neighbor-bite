import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../shared/common-components/Button/Button';
import { QuantityBar } from '../../../shared/common-components/QuantityBar/QuantityBar';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { getFoodDetails, listFoods } from '../api/food.api';
import { FoodGallery } from '../components/FoodGallery';
import { ReservePanel } from '../components/ReservePanel';
import type { FeedItem, FoodDetails } from '../types/food.types';
import { loadCoords } from '../utils/deviceLocation';
import { dayAndTime, timeAgo, timeLeft } from '../utils/time';
import './FoodDetailsPage.scss';

// /food/:id. Keyed by id, so opening another post (e.g. from "Similar nearby")
// starts with fresh state.
export default function FoodDetailsPage() {
  const { id } = useParams();
  const foodId = /^\d+$/.test(id ?? '') ? Number(id) : null;
  return foodId ? <FoodDetailsView key={foodId} foodId={foodId} /> : <NotFound />;
}

function NotFound({ backTo = '/feed' }: { backTo?: string }) {
  return (
    <div className="details-missing">
      <div className="details-missing-icon">
        <Icon name="search" size="lg" />
      </div>
      <h1>This food isn't available</h1>
      <p>It may have been collected, cancelled or expired, or the link is wrong.</p>
      <Link to={backTo} className="btn btn-primary">
        Find other food
      </Link>
    </div>
  );
}

interface LoadState {
  /** Which load this answer belongs to */
  version: number;
  food?: FoodDetails;
  error?: string;
  notFound?: boolean;
}

function FoodDetailsView({ foodId }: { foodId: number }) {
  const location = useLocation();
  const backTo = (location.state as { from?: string } | null)?.from ?? '/feed';

  const [coords] = useState(loadCoords);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [similar, setSimilar] = useState<FeedItem[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const food = loaded?.food;
  const loading = loaded?.version !== version;
  const categoryId = food?.category?.food_category_id;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getFoodDetails(foodId, coords)
      .then((answer) => {
        if (cancelled) return;
        setLoaded({ version, food: answer });
        setNow(Date.now());
      })
      .catch((error) => {
        if (cancelled) return;
        const info = getApiError(error, 'Could not load this food.');
        // Keep showing the post if only a refresh failed.
        setLoaded((current) => ({
          version,
          food: current?.food,
          notFound: info.status === 404,
          error: info.message,
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [foodId, coords, version]);

  // "Similar nearby": same category, near the same place, without this post.
  useEffect(() => {
    if (!categoryId) return;
    const controller = new AbortController();
    listFoods({ category_ids: [categoryId], limit: 4, ...coords }, controller.signal)
      .then((result) => setSimilar(result.items.filter((item) => item.food_post_id !== foodId).slice(0, 3)))
      .catch(() => {});
    return () => controller.abort();
  }, [categoryId, foodId, coords]);

  const reload = () => setVersion((v) => v + 1);

  if (loaded?.notFound && !food) return <NotFound backTo={backTo} />;

  if (!food) {
    return loaded?.error ? (
      <div className="details-page">
        <Alert variant="danger">
          <div className="details-alert-row">
            <span>{loaded.error}</span>
            <Button size="sm" variant="outline" onClick={reload}>
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    ) : (
      <div className="details-page" aria-busy="true">
        <div className="details-layout">
          <div className="details-skeleton tall" />
          <div className="details-skeleton" />
        </div>
      </div>
    );
  }

  const until = new Date(food.available_until);
  const left = timeLeft(until, now);
  const distance =
    food.distance_km === null ? null : food.distance_km < 1 ? 'Under 1 km away' : `~${food.distance_km} km away`;
  const pickup = food.pickup;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${pickup.latitude},${pickup.longitude}`;

  return (
    <div className={`details-page${loading ? ' is-refreshing' : ''}`}>
      <nav className="details-crumbs" aria-label="Breadcrumb">
        <Link to={backTo}>Available food</Link>
        <Icon name="right" size="sm" />
        {food.category && (
          <>
            <span>{food.category.name}</span>
            <Icon name="right" size="sm" />
          </>
        )}
        <span className="current">{food.title}</span>
      </nav>

      {loaded?.error && (
        <Alert variant="warn" className="details-gap">
          {loaded.error}
        </Alert>
      )}

      <div className="details-layout">
        {/* ---------- Left: photos and information ---------- */}
        <div className="details-main">
          <FoodGallery images={food.images} title={food.title} />

          <section className="details-card">
            <h2>About this food</h2>
            <p className="details-text">{food.description || 'The provider did not add a description.'}</p>
          </section>

          <section className="details-card">
            <h2>
              <Icon name="check" className="details-green" />
              Food safety
            </h2>
            <div className="details-tiles">
              <div className="details-tile">
                <Icon name="clock" />
                <div>
                  <small>Prepared at</small>
                  <b>{food.prepared_at ? dayAndTime(new Date(food.prepared_at), now, true) : 'Not given'}</b>
                </div>
              </div>
              <div className="details-tile">
                <Icon name="bell" />
                <div>
                  <small>Collect before</small>
                  <b>{dayAndTime(until, now, true)}</b>
                </div>
              </div>
            </div>

            <div className="details-sub">
              <h3>Ingredients</h3>
              <p className="details-text">{food.ingredients || 'Not listed.'}</p>
            </div>

            <div className="details-sub">
              <h3>Known allergens</h3>
              {food.allergens.length > 0 ? (
                <div className="details-tags">
                  {food.allergens.map((allergen) => (
                    <span key={allergen.allergen_id} className="details-tag warn">
                      <Icon name="alert" size="sm" />
                      {allergen.name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="details-text">The provider listed no allergens.</p>
              )}
            </div>

            <Alert variant="warn" className="details-gap-top">
              Always check food before eating it. NeighborBite can't guarantee that shared food is safe.
            </Alert>
          </section>

          <section className="details-card">
            <div className="details-card-head">
              <h2>
                <Icon name="pin" className="details-green" />
                Pickup location
              </h2>
              {!pickup.exact && <span className="details-muted">Approximate until you reserve</span>}
            </div>
            {pickup.exact ? (
              <div className="details-address">
                <div>
                  {pickup.label && <b>{pickup.label}</b>}
                  <p>
                    {pickup.address_line}
                    {pickup.city ? `, ${pickup.city}` : ''}
                  </p>
                  {distance && <p className="details-muted">{distance}</p>}
                </div>
                <a className="btn btn-outline btn-sm" href={mapsUrl} target="_blank" rel="noreferrer">
                  <Icon name="pin" size="sm" />
                  Open in Maps
                </a>
              </div>
            ) : (
              <div className="details-address">
                <div>
                  <b>{pickup.city ? `Around ${pickup.city}` : 'Approximate area'}</b>
                  {distance && <p>{distance}</p>}
                </div>
                <span className="details-muted">The exact address is shared after you reserve.</span>
              </div>
            )}
          </section>
        </div>

        {/* ---------- Right: reserve, provider, similar ---------- */}
        <aside className="details-side">
          <section className="details-card">
            <div className="details-badges">
              <VegMark isVeg={food.is_vegetarian} showLabel />
              {food.category && <span className="details-tag">{food.category.name}</span>}
              <StatusBadge status={food.status} />
            </div>
            <h1 className="details-title">{food.title}</h1>
            <p className="details-muted details-posted">
              <Icon name="clock" size="sm" />
              Posted {timeAgo(new Date(food.created_at), now)}
              {distance && ` · ${distance}`}
            </p>

            <div className="details-divider" />

            <div className="details-qty-head">
              <span className="details-label">Quantity</span>
              <span className={`details-countdown${left ? '' : ' over'}`}>
                <Icon name="clock" size="sm" />
                {left ?? 'Collection time over'}
              </span>
            </div>
            <QuantityBar
              total={food.total_quantity}
              available={food.available_quantity}
              reserved={food.reserved_quantity}
              collected={food.collected_quantity}
              unit={food.quantity_unit}
              size="lg"
              showSummary
            />

            <div className="details-divider" />

            <ReservePanel food={food} now={now} onChanged={reload} />
          </section>

          <section className="details-card">
            <div className="details-provider">
              <Avatar name={food.provider.display_name} src={food.provider.avatar_url} />
              <div>
                <b>{food.viewer.is_owner ? 'You' : food.provider.display_name}</b>
                <p className="details-muted">
                  {food.provider.rating !== null
                    ? `★ ${food.provider.rating} · ${food.provider.review_count} review${food.provider.review_count === 1 ? '' : 's'}`
                    : 'No reviews yet'}
                </p>
              </div>
            </div>
            {!food.viewer.is_owner && (
              <Link to={`/report?food=${food.food_post_id}`} className="details-report">
                <Icon name="flag" size="sm" />
                Report this listing
              </Link>
            )}
          </section>

          {similar.length > 0 && (
            <section className="details-card details-similar">
              <h3>Similar nearby</h3>
              {similar.map((item) => (
                <Link key={item.food_post_id} to={`/food/${item.food_post_id}`} state={{ from: backTo }} className="details-similar-row">
                  <span className="details-similar-img">
                    {item.cover_image_url ? <img src={fileUrl(item.cover_image_url)} alt="" /> : <Icon name="image" size="sm" />}
                  </span>
                  <span className="details-similar-text">
                    <span className="details-similar-title">
                      <VegMark isVeg={item.is_vegetarian} />
                      {item.title}
                    </span>
                    <small>
                      {item.provider.display_name}
                      {item.distance_km !== null && ` · ~${item.distance_km} km`}
                    </small>
                  </span>
                  <span className="details-similar-qty">
                    {item.available_quantity}/{item.total_quantity}
                  </span>
                </Link>
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
