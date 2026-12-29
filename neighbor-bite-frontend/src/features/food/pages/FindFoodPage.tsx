import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Input } from '../../../shared/common-components/Input/Input';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { useConfig } from '../../../shared/config/ConfigContext';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { getAllergens, getCategories, listFoods } from '../api/food.api';
import { getAiRecommendations, type RecommendationsResponse } from '../../assistant/api/ai.api';
import { FiltersDrawer } from '../components/FiltersDrawer';
import { FoodCard } from '../components/FoodCard';
import { FoodMapView } from '../components/FoodMapView';
import type { Allergen, FeedResult, FoodCategory, MapResult } from '../types/food.types';
import {
  DEFAULT_RADIUS_KM,
  FILTER_KEYS,
  filtersToUrl,
  MAX_RADIUS_KM,
  PAGE_SIZE,
  readFeedParams,
  SORT_OPTIONS,
  type FeedFilterValues,
} from '../utils/feedFilters';
import { loadCoords, saveCoords, type Coords } from '../utils/deviceLocation';
import './FindFoodPage.scss';

/** Page numbers to show: 1 … 4 5 6 … 16 */
function pageList(current: number, total: number): (number | '…')[] {
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const list: (number | '…')[] = [];
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) list.push('…');
    list.push(page);
  });
  return list;
}

interface FeedState {
  /** Which request this answer belongs to */
  key: string;
  result?: FeedResult;
  error?: string;
}

export default function FindFoodPage() {
  const { config } = useConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlKey = searchParams.toString();
  const params = readFeedParams(searchParams);
  // /feed shows the grid, /feed/map the map; both use the same filters.
  const view = useLocation().pathname.replace(/\/$/, '') === '/feed/map' ? 'map' : 'grid';
  const [mapResult, setMapResult] = useState<MapResult | null>(null);

  const [coords, setCoords] = useState<Coords | null>(loadCoords);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const [feed, setFeed] = useState<FeedState | null>(null);
  const [reloads, setReloads] = useState(0);
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [aiPicks, setAiPicks] = useState<RecommendationsResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Search box: typed text goes to the URL 300 ms after the user stops typing.
  const [search, setSearch] = useState(params.q);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const requestKey = JSON.stringify([urlKey, coords, reloads]);
  const loading = feed?.key !== requestKey;
  // While a new page loads, keep showing the previous results (dimmed).
  const result = feed?.result;
  // What the header shows (location, applied filters): from whichever view is open.
  const shown = view === 'map' ? mapResult : result;
  // Switching views keeps the filters but not the page number.
  const viewSearch = (() => {
    const next = new URLSearchParams(urlKey);
    next.delete('page');
    const text = next.toString();
    return text ? `?${text}` : '';
  })();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearInterval(timer);
      clearTimeout(searchTimer.current);
    };
  }, []);

  useEffect(() => {
    getCategories().then(setCategories).catch(() => setCategories([]));
    getAllergens().then(setAllergens).catch(() => setAllergens([]));
  }, []);

  useEffect(() => {
    // The map loads its own posts.
    if (view === 'map') return;
    const key = JSON.stringify([urlKey, coords, reloads]);
    const controller = new AbortController();
    listFoods(
      { ...readFeedParams(new URLSearchParams(urlKey)), ...coords, limit: PAGE_SIZE },
      controller.signal,
    )
      .then((answer) => {
        setFeed({ key, result: answer });
        setNow(Date.now());
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        // Keep the real cause in the browser console; the alert stays friendly.
        console.error('Find food: loading the list failed', error);
        const info = getApiError(error, 'Could not load food near you.');
        setFeed((current) => ({
          key,
          result: current?.result,
          error: info.status ? `${info.message} (error ${info.status})` : info.message,
        }));
      });
    return () => controller.abort();
  }, [urlKey, coords, reloads, view]);

  /** Changes URL params (null deletes); any change except paging goes back to page 1. */
  const updateUrl = useCallback(
    (changes: Record<string, string | null>, options: { keepPage?: boolean; replace?: boolean } = {}) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
          }
          if (!options.keepPage) next.delete('page');
          return next;
        },
        { replace: options.replace },
      );
    },
    [setSearchParams],
  );

  function onSearchChange(value: string) {
    setSearch(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => updateUrl({ q: value.trim() }, { replace: true }), 300);
  }

  function onSearchSubmit(event: FormEvent) {
    event.preventDefault();
    clearTimeout(searchTimer.current);
    updateUrl({ q: search.trim() });
  }

  function clearSearch() {
    clearTimeout(searchTimer.current);
    setSearch('');
    updateUrl({ q: null });
  }

  function locateMe() {
    if (!navigator.geolocation) {
      setLocateError("This browser can't share your location.");
      return;
    }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        saveCoords(next);
        setCoords(next);
        setLocating(false);
      },
      (error) => {
        setLocating(false);
        setLocateError(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. Allow it in your browser, or use a saved address.'
            : "We couldn't find your location. Please try again.",
        );
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }

  function backToSavedAddress() {
    saveCoords(null);
    setCoords(null);
    setLocateError(null);
  }

  // The filters in effect: the URL first, then what the server applied
  // (the user's saved preferences), then the defaults.
  const applied: FeedFilterValues = {
    sort: params.sort ?? result?.filters.sort ?? 'nearest',
    veg: params.veg ?? shown?.filters.veg ?? 'all',
    radius_km: params.radius_km ?? shown?.filters.radius_km ?? DEFAULT_RADIUS_KM,
    category_ids: params.category_ids,
    available_now: params.available_now,
    exclude_allergen_ids: params.exclude_allergen_ids,
  };
  const hasLocation = shown ? shown.origin !== null : coords !== null;
  const activeFilters =
    (applied.category_ids.length ? 1 : 0) +
    (applied.veg !== 'all' ? 1 : 0) +
    (applied.available_now ? 0 : 1) +
    (applied.exclude_allergen_ids.length ? 1 : 0);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  function applyFilters(values: FeedFilterValues) {
    updateUrl(filtersToUrl(values));
    setDrawerOpen(false);
  }

  function resetFilters() {
    updateUrl(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])));
    setDrawerOpen(false);
  }

  function goToPage(page: number) {
    updateUrl({ page: page > 1 ? String(page) : null }, { keepPage: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const categoryName = (id: number) =>
    categories.find((category) => category.food_category_id === id)?.name ?? 'Category';
  const allergenNames = applied.exclude_allergen_ids
    .map((id) => allergens.find((allergen) => allergen.allergen_id === id)?.name)
    .filter(Boolean)
    .join(', ');

  const origin = shown?.origin;
  const total = result?.total ?? 0;
  const first = result ? (result.page - 1) * result.limit + 1 : 0;
  const last = result ? first + result.items.length - 1 : 0;

  let subtitle = 'Finding food near you…';
  if (view === 'map') {
    if (mapResult) {
      const count = mapResult.total;
      subtitle = `${count} listing${count === 1 ? '' : 's'} in view · select a pin for details`;
      if (mapResult.filters.q) subtitle += ` · matching "${mapResult.filters.q}"`;
    }
  } else if (result) {
    const count = `${total} listing${total === 1 ? '' : 's'}`;
    subtitle =
      result.filters.radius_km !== null
        ? `${count} within ${result.filters.radius_km} km`
        : `${count} · newest first`;
    if (result.filters.q) subtitle += ` matching "${result.filters.q}"`;
  }

  return (
    <div className="feed-page">
      <div className="feed-head">
        <div>
          <h1>Available food</h1>
          <p>{subtitle}</p>
        </div>
        <div className="feed-head-actions">
          <nav className="feed-views" aria-label="View">
            <NavLink to={{ pathname: '/feed', search: viewSearch }} end className={() => (view === 'grid' ? 'on' : '')}>
              <Icon name="grid" size="sm" />
              Grid
            </NavLink>
            <NavLink to={{ pathname: '/feed/map', search: viewSearch }} className={() => (view === 'map' ? 'on' : '')}>
              <Icon name="map" size="sm" />
              Map
            </NavLink>
          </nav>
          <Link to="/post-food" className="btn btn-outline btn-sm">
            <Icon name="plus" size="sm" />
            Post food
          </Link>
          {config.ai.recommendations && (
            <Button
              type="button"
              variant="soft"
              size="sm"
              icon={<Icon name="sparkles" size="sm" />}
              disabled={aiLoading}
              onClick={async () => {
                setAiLoading(true);
                setAiError(null);
                try {
                  setAiPicks(await getAiRecommendations(params.veg === 'veg'));
                } catch (err) {
                  setAiError(getApiError(err, 'Could not load AI recommendations.').message);
                } finally {
                  setAiLoading(false);
                }
              }}
            >
              {aiLoading ? 'Picking…' : 'AI Picks'}
            </Button>
          )}
        </div>
      </div>

      {aiError && (
        <Alert variant="danger" className="feed-alert">
          {aiError}
        </Alert>
      )}

      {aiPicks && (
        <div className="feed-ai-picks">
          <div className="feed-ai-head">
            <span>
              <Icon name="sparkles" size="sm" /> <b>AI Picks:</b> {aiPicks.summary}
            </span>
            <button type="button" className="feed-link" onClick={() => setAiPicks(null)}>
              Dismiss
            </button>
          </div>
          {aiPicks.picks.length > 0 && (
            <div className="feed-ai-list">
              {aiPicks.picks.map((pick) => (
                <Link key={pick.food_post_id} to={`/food/${pick.food_post_id}`} className="feed-ai-item">
                  <b>
                    <VegMark isVeg={pick.is_vegetarian} /> {pick.title}
                  </b>
                  <small>
                    {pick.available_quantity} {pick.quantity_unit} · {pick.reason}
                  </small>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Where distances are measured from */}
      {origin ? (
        <div className="feed-location">
          <Icon name="pin" size="sm" />
          <span>
            Near <b>{origin.source === 'device' ? 'your current location' : origin.label || 'your saved address'}</b>
          </span>
          {origin.source === 'device' ? (
            <button type="button" className="feed-link" onClick={backToSavedAddress}>
              Use my saved address
            </button>
          ) : (
            <button type="button" className="feed-link" onClick={locateMe} disabled={locating}>
              {locating ? 'Finding you…' : 'Use my current location'}
            </button>
          )}
        </div>
      ) : (
        shown && (
          <Alert variant="warn" className="feed-alert">
            <div className="feed-alert-body">
              <span>
                We don't know where you are yet, so this shows the newest food everywhere. Share your
                location, or add an address with a map location in your{' '}
                <Link to="/profile" className="feed-link">
                  profile
                </Link>
                .
              </span>
              <Button size="sm" variant="soft" onClick={locateMe} isLoading={locating} icon={<Icon name="locate" size="sm" />}>
                Use my location
              </Button>
            </div>
          </Alert>
        )
      )}
      {locateError && (
        <Alert variant="danger" className="feed-alert">
          {locateError}
        </Alert>
      )}

      {/* Search and filters */}
      <form className="feed-search" onSubmit={onSearchSubmit} role="search">
        <Input
          className="feed-search-input"
          type="search"
          placeholder="Search food, e.g. biryani, bread, fruits…"
          aria-label="Search food"
          value={search}
          maxLength={100}
          onChange={(event) => onSearchChange(event.target.value)}
          prefixIcon={<Icon name="search" size="sm" />}
          suffix={
            search ? (
              <button type="button" className="feed-icon-btn" onClick={clearSearch} aria-label="Clear search">
                <Icon name="x" size="sm" />
              </button>
            ) : undefined
          }
        />
        <Button type="button" variant="outline" onClick={() => setDrawerOpen(true)} icon={<Icon name="sliders" size="sm" />}>
          Filters{activeFilters > 0 && <span className="feed-count">{activeFilters}</span>}
        </Button>
      </form>

      <div className="feed-chips">
        <button
          type="button"
          className={`feed-chip${applied.veg === 'veg' ? ' on' : ''}`}
          aria-pressed={applied.veg === 'veg'}
          onClick={() => updateUrl({ veg: applied.veg === 'veg' ? 'all' : 'veg' })}
        >
          <VegMark isVeg />
          Veg only
        </button>
        {hasLocation && (
          <button type="button" className="feed-chip on" onClick={() => setDrawerOpen(true)}>
            Within {applied.radius_km} km
          </button>
        )}
        <button
          type="button"
          className={`feed-chip${applied.available_now ? ' on' : ''}`}
          aria-pressed={applied.available_now}
          onClick={() => updateUrl({ available: applied.available_now ? 'all' : null })}
        >
          Available now
        </button>
        {applied.category_ids.length > 0 && (
          <button
            type="button"
            className="feed-chip on"
            onClick={() => updateUrl({ category: null })}
            aria-label="Clear category filter"
          >
            {applied.category_ids.length === 1
              ? categoryName(applied.category_ids[0])
              : `${applied.category_ids.length} categories`}
            <Icon name="x" size="sm" />
          </button>
        )}
        {applied.exclude_allergen_ids.length > 0 && (
          <button
            type="button"
            className="feed-chip on"
            onClick={() => updateUrl({ no: null })}
            aria-label="Clear allergen filter"
          >
            No {allergenNames || `${applied.exclude_allergen_ids.length} allergens`}
            <Icon name="x" size="sm" />
          </button>
        )}

        <span className="feed-grow" />
        {view === 'grid' && (
          <label className="feed-sort">
            <span>Sort</span>
            <select
              value={applied.sort}
              onChange={(event) => updateUrl({ sort: event.target.value === 'nearest' ? null : event.target.value })}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value} disabled={option.value === 'nearest' && !hasLocation}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {view === 'map' && (
        <FoodMapView
          urlKey={urlKey}
          coords={coords}
          radiusParam={params.radius_km}
          now={now}
          onResult={setMapResult}
        />
      )}

      {view === 'grid' && feed?.error && !loading && (
        <Alert variant="danger" className="feed-alert">
          <div className="feed-alert-body">
            <span>{feed.error}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {/* Results */}
      {view === 'map' ? null : !result && loading ? (
        <div className="feed-grid" aria-busy="true" aria-label="Loading food">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="feed-skeleton" />
          ))}
        </div>
      ) : result && result.items.length > 0 ? (
        <>
          <div className={`feed-grid${loading ? ' is-loading' : ''}`} aria-busy={loading}>
            {result.items.map((item) => (
              <FoodCard key={item.food_post_id} item={item} now={now} />
            ))}
          </div>

          {result.total_pages > 1 && (
            <nav className="feed-pager" aria-label="Pages">
              <span>
                Showing {first}–{last} of {total}
              </span>
              <div className="feed-pages">
                <button
                  type="button"
                  disabled={result.page <= 1}
                  onClick={() => goToPage(result.page - 1)}
                  aria-label="Previous page"
                >
                  <Icon name="left" size="sm" />
                </button>
                {pageList(result.page, result.total_pages).map((page, index) =>
                  page === '…' ? (
                    <span key={`gap-${index}`} className="feed-gap">
                      …
                    </span>
                  ) : (
                    <button
                      key={page}
                      type="button"
                      className={page === result.page ? 'on' : ''}
                      aria-current={page === result.page ? 'page' : undefined}
                      onClick={() => goToPage(page)}
                    >
                      {page}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  disabled={result.page >= result.total_pages}
                  onClick={() => goToPage(result.page + 1)}
                  aria-label="Next page"
                >
                  <Icon name="right" size="sm" />
                </button>
              </div>
            </nav>
          )}
        </>
      ) : (
        result && (
          <div className={`feed-empty${loading ? ' is-loading' : ''}`}>
            <div className="feed-empty-icon">
              <Icon name="search" size="lg" />
            </div>
            <h3>{result.page > 1 ? 'No more food on this page' : 'No food matches right now'}</h3>
            <p>
              {result.filters.q
                ? `Nothing matches "${result.filters.q}" with these filters.`
                : 'New food is posted all the time. Try widening your search, or check back soon.'}
            </p>
            <div className="feed-empty-actions">
              {result.page > 1 && (
                <Button size="sm" variant="outline" onClick={() => goToPage(1)}>
                  Back to page 1
                </Button>
              )}
              {result.filters.radius_km !== null && result.filters.radius_km < MAX_RADIUS_KM && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateUrl({ radius: String(Math.min(MAX_RADIUS_KM, result.filters.radius_km! * 2)) })
                  }
                >
                  Search within {Math.min(MAX_RADIUS_KM, result.filters.radius_km * 2)} km
                </Button>
              )}
              {(activeFilters > 0 || result.filters.q) && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    clearSearch();
                    resetFilters();
                  }}
                >
                  Clear search and filters
                </Button>
              )}
            </div>
          </div>
        )
      )}

      {drawerOpen && (
        <FiltersDrawer
          initial={applied}
          categories={categories}
          allergens={allergens}
          hasLocation={hasLocation}
          onApply={applyFilters}
          onReset={resetFilters}
          onClose={closeDrawer}
        />
      )}
    </div>
  );
}
