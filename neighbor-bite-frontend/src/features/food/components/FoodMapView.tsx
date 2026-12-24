import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Link, useLocation } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { StatusBadge } from '../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { getFoodMap } from '../api/food.api';
import type { MapBounds, MapItem, MapResult } from '../types/food.types';
import type { Coords } from '../utils/deviceLocation';
import { readFeedParams } from '../utils/feedFilters';
import { loadMapState, sameBounds, saveMapState, STATUS_LABELS, type SavedView } from '../utils/mapView';
import { deadlineLabel, minutesLeft } from '../utils/time';
import { FoodMap, type FitRequest } from './FoodMap';

interface FoodMapViewProps {
  /** The page's URL query (filters) */
  urlKey: string;
  coords: Coords | null;
  /** The radius chosen in the URL, if any; changing it re-centres the map */
  radiusParam: number | undefined;
  now: number;
  /** The latest answer, so the page header can show the location and filters */
  onResult: (result: MapResult | null) => void;
}

interface MapState {
  key: string;
  result?: MapResult;
  error?: string;
}

/** The area to show for a first load: the radius circle, else all the pins. */
function fitBoundsFor(result: MapResult): L.LatLngBounds | null {
  if (result.origin) {
    const km = result.filters.radius_km ?? 5;
    return L.latLng(result.origin.latitude, result.origin.longitude).toBounds(km * 2000);
  }
  if (result.items.length > 0) {
    return L.latLngBounds(result.items.map((item) => [item.latitude, item.longitude] as [number, number]));
  }
  return null;
}

// /feed/map: the same filters as the grid; the map's area replaces paging.
export function FoodMapView({ urlKey, coords, radiusParam, now, onResult }: FoodMapViewProps) {
  // Paging and sort don't apply to the map.
  const filters = new URLSearchParams(urlKey);
  filters.delete('page');
  filters.delete('sort');
  const filterKey = filters.toString();

  // A new location or radius starts again from the radius circle.
  const fitKey = JSON.stringify([coords, radiusParam ?? null]);
  const [saved] = useState(() => loadMapState(fitKey));
  const [area, setArea] = useState<{ key: string; bounds: MapBounds } | null>(
    saved && { key: saved.key, bounds: saved.bounds },
  );
  const bounds = area?.key === fitKey ? area.bounds : null;
  const boundsKey = JSON.stringify(bounds);

  const [data, setData] = useState<MapState | null>(null);
  const [reloads, setReloads] = useState(0);
  const requestKey = JSON.stringify([filterKey, coords, boundsKey, reloads]);
  const loading = data?.key !== requestKey;
  const result = data?.result;

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const rows = useRef(new Map<number, HTMLButtonElement>());

  useEffect(() => {
    const key = JSON.stringify([filterKey, coords, boundsKey, reloads]);
    const controller = new AbortController();
    getFoodMap(
      { ...readFeedParams(new URLSearchParams(filterKey)), ...coords },
      JSON.parse(boundsKey) as MapBounds | null,
      controller.signal,
    )
      .then((answer) => setData({ key, result: answer }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('Map view: loading the map failed', error);
        const info = getApiError(error, 'Could not load the map.');
        setData((current) => ({
          key,
          result: current?.result,
          error: info.status ? `${info.message} (error ${info.status})` : info.message,
        }));
      });
    return () => controller.abort();
  }, [filterKey, coords, boundsKey, reloads]);

  useEffect(() => {
    onResult(result ?? null);
  }, [result, onResult]);

  // First load (no area yet): once the answer is in, fit the map to it.
  const fit: FitRequest | null =
    bounds === null && result && !loading ? { key: fitKey, bounds: fitBoundsFor(result) } : null;

  // The map keeps the latest version of this in a ref, so it needn't be stable.
  function handleBounds(next: MapBounds, view: SavedView) {
    setArea((current) =>
      current?.key === fitKey && sameBounds(current.bounds, next) ? current : { key: fitKey, bounds: next },
    );
    saveMapState({ key: fitKey, bounds: next, view });
  }

  // A pin was clicked: select it and bring its row into view.
  const selectFromMap = useCallback((id: number) => {
    setSelectedId(id);
    rows.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const items = result?.items ?? [];
  const selected = items.find((item) => item.food_post_id === selectedId) ?? null;

  return (
    <div className="fm">
      {data?.error && !loading && (
        <Alert variant="danger">
          <div className="fm-alert">
            <span>{data.error}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      <div className="fm-bar">
        <ul className="fm-legend" aria-label="Map key">
          {(Object.keys(STATUS_LABELS) as MapItem['status'][]).map((status) => (
            <li key={status}>
              <span className={`fm-key fm-pin--${status.toLowerCase()}`} aria-hidden="true">
                <span className="fm-pin-glyph" />
              </span>
              {STATUS_LABELS[status]}
            </li>
          ))}
          {result?.origin && (
            <li>
              <span className="fm-key-origin" aria-hidden="true" />
              {result.origin.source === 'device' ? 'You' : 'Your address'}
            </li>
          )}
        </ul>
        <span className="fm-note">
          {result?.truncated
            ? `Showing the nearest ${items.length} of ${result.total}. Zoom in to see the rest.`
            : 'Pins show the area (about 1 km), not the exact pickup spot.'}
        </span>
      </div>

      <div className="fm-split">
        <div className="fm-list" aria-label="Food in this area" aria-busy={loading}>
          {!result ? (
            <div className="fm-list-skeleton" />
          ) : items.length === 0 ? (
            <p className="fm-list-empty">No food in this area. Zoom out or change the filters.</p>
          ) : (
            items.map((item) => (
              <button
                key={item.food_post_id}
                type="button"
                ref={(el) => {
                  if (el) rows.current.set(item.food_post_id, el);
                  else rows.current.delete(item.food_post_id);
                }}
                className={`fm-row${item.food_post_id === selectedId ? ' on' : ''}`}
                aria-pressed={item.food_post_id === selectedId}
                onClick={() => setSelectedId(item.food_post_id)}
                onMouseEnter={() => setHoveredId(item.food_post_id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(item.food_post_id)}
                onBlur={() => setHoveredId(null)}
              >
                <span className="fm-row-img">
                  {item.cover_image_url ? (
                    <img src={fileUrl(item.cover_image_url)} alt="" loading="lazy" />
                  ) : (
                    <Icon name="image" size="sm" />
                  )}
                </span>
                <span className="fm-row-text">
                  <b>
                    <VegMark isVeg={item.is_vegetarian} />
                    {item.title}
                  </b>
                  <small>
                    {item.is_mine && 'Your post · '}
                    {item.available_quantity} of {item.total_quantity} {item.quantity_unit} left
                    {item.distance_km !== null && ` · ${item.distance_km < 1 ? '< 1' : `~${item.distance_km}`} km`}
                    {' · '}
                    {minutesLeft(new Date(item.available_until), now) ??
                      `until ${deadlineLabel(new Date(item.available_until), now)}`}
                  </small>
                </span>
                <StatusBadge status={item.status} />
              </button>
            ))
          )}
        </div>

        <div className={`fm-map-wrap${loading ? ' is-loading' : ''}`}>
          {result || saved ? (
            <FoodMap
              items={items}
              origin={result?.origin ?? null}
              radiusKm={result?.filters.radius_km ?? null}
              fit={fit}
              initialView={saved?.view ?? null}
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={selectFromMap}
              onBounds={handleBounds}
            />
          ) : (
            <div className="fm-map-skeleton" aria-busy="true" aria-label="Loading map" />
          )}
          {loading && result && <span className="fm-updating">Updating…</span>}
          {selected && <SelectedCard item={selected} now={now} onClose={() => setSelectedId(null)} />}
        </div>
      </div>
    </div>
  );
}

function SelectedCard({ item, now, onClose }: { item: MapItem; now: number; onClose: () => void }) {
  // Lets the details page link back to this map (filters included).
  const location = useLocation();
  const until = new Date(item.available_until);
  return (
    <section className="fm-card" aria-label={`Selected: ${item.title}`}>
      <button type="button" className="fm-card-close" onClick={onClose} aria-label="Close">
        <Icon name="x" size="sm" />
      </button>
      <span className="fm-card-img">
        {item.cover_image_url ? <img src={fileUrl(item.cover_image_url)} alt="" /> : <Icon name="image" />}
      </span>
      <div className="fm-card-body">
        <b>
          <VegMark isVeg={item.is_vegetarian} />
          {item.title}
        </b>
        <small>
          {item.is_mine ? 'Your post' : item.provider.display_name}
          {item.category && ` · ${item.category.name}`}
        </small>
        <div className="fm-card-meta">
          <StatusBadge status={item.status} />
          <span>
            {item.available_quantity} of {item.total_quantity} {item.quantity_unit} left
          </span>
          {item.distance_km !== null && <span>{item.distance_km < 1 ? '< 1' : `~${item.distance_km}`} km away</span>}
          <span title={until.toLocaleString()}>{minutesLeft(until, now) ?? `Until ${deadlineLabel(until, now)}`}</span>
        </div>
        <Link
          to={`/food/${item.food_post_id}`}
          state={{ from: location.pathname + location.search }}
          className="btn btn-primary btn-sm"
        >
          View details
        </Link>
      </div>
    </section>
  );
}
