import { Link, useLocation } from 'react-router-dom';
import { QuantityBar } from '../../../shared/common-components/QuantityBar/QuantityBar';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import type { FeedItem } from '../types/food.types';
import { deadlineLabel, minutesLeft } from '../utils/time';
import './FoodCard.scss';

interface FoodCardProps {
  item: FeedItem;
  /** Current time, passed in so the card stays pure */
  now: number;
}

export function FoodCard({ item, now }: FoodCardProps) {
  const until = new Date(item.available_until);
  const soon = minutesLeft(until, now);
  const canReserve = item.available_quantity > 0 && !item.is_mine;
  const href = `/food/${item.food_post_id}`;
  // Lets the details page link back to this exact list (filters and page).
  const location = useLocation();
  const back = { from: location.pathname + location.search };

  return (
    <article className="food-card">
      <Link to={href} state={back} className="food-card-img" tabIndex={-1} aria-hidden="true">
        {item.cover_image_url ? (
          <img src={fileUrl(item.cover_image_url)} alt="" loading="lazy" />
        ) : (
          <Icon name="image" size="lg" />
        )}
        <span className="food-card-veg">
          <VegMark isVeg={item.is_vegetarian} />
        </span>
        <span className="food-card-status">
          <StatusBadge status={item.status} />
        </span>
        {item.distance_km !== null && (
          <span className="food-card-pill">
            <Icon name="pin" size="sm" />
            {item.distance_km < 1 ? '< 1' : `~${item.distance_km}`} km
          </span>
        )}
      </Link>

      <div className="food-card-body">
        <div>
          <h3 className="food-card-title">
            <Link to={href} state={back}>{item.title}</Link>
          </h3>
          <div className="food-card-meta">
            {item.category && <span>{item.category.name}</span>}
            <span>{item.is_mine ? 'Your post' : item.provider.display_name}</span>
            {item.provider.rating !== null && <span>★ {item.provider.rating}</span>}
          </div>
        </div>

        <QuantityBar
          total={item.total_quantity}
          available={item.available_quantity}
          reserved={item.reserved_quantity}
          collected={item.collected_quantity}
          unit={item.quantity_unit}
        />

        <div className="food-card-foot">
          <span>
            <b>{item.available_quantity}</b> of {item.total_quantity} {item.quantity_unit} left
          </span>
          <span className={`food-card-deadline${soon ? ' soon' : ''}`} title={until.toLocaleString()}>
            <Icon name="clock" size="sm" />
            {soon ?? deadlineLabel(until, now)}
          </span>
        </div>

        <Link
          to={href} state={back}
          className={`btn btn-sm btn-block ${canReserve ? 'btn-soft' : 'btn-outline'}`}
        >
          {item.is_mine ? 'View your post' : canReserve ? 'View & reserve' : 'Fully reserved'}
        </Link>
      </div>
    </article>
  );
}
