import { useEffect, useState } from 'react';
import { Button } from '../../../shared/common-components/Button/Button';
import { Checkbox } from '../../../shared/common-components/Checkbox/Checkbox';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import type { Allergen, FoodCategory } from '../types/food.types';
import { categoryIcon } from '../utils/categoryIcons';
import {
  MAX_RADIUS_KM,
  SORT_OPTIONS,
  VEG_OPTIONS,
  type FeedFilterValues,
} from '../utils/feedFilters';
import './FiltersDrawer.scss';

function toggle(ids: number[], id: number) {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

interface FiltersDrawerProps {
  initial: FeedFilterValues;
  categories: FoodCategory[];
  allergens: Allergen[];
  /** Distance only matters when we know where the user is */
  hasLocation: boolean;
  onApply: (values: FeedFilterValues) => void;
  onReset: () => void;
  onClose: () => void;
}

// Mounted only while open, so the draft starts from the applied filters each time.
export function FiltersDrawer({
  initial,
  categories,
  allergens,
  hasLocation,
  onApply,
  onReset,
  onClose,
}: FiltersDrawerProps) {
  const [draft, setDraft] = useState(initial);
  const set = <K extends keyof FeedFilterValues>(key: K, value: FeedFilterValues[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div
      className="feed-drawer-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside className="feed-drawer" role="dialog" aria-modal="true" aria-label="Filters and sort">
        <div className="feed-drawer-head">
          <h2>Filters &amp; sort</h2>
          <button type="button" className="feed-icon-btn" onClick={onClose} aria-label="Close filters">
            <Icon name="x" />
          </button>
        </div>

        <div className="feed-drawer-body">
          <section className="feed-fgroup">
            <h4>Sort by</h4>
            <div className="feed-radios">
              {SORT_OPTIONS.map((option) => (
                <label key={option.value} className="feed-radio">
                  <input
                    type="radio"
                    name="feed-sort"
                    checked={draft.sort === option.value}
                    disabled={option.value === 'nearest' && !hasLocation}
                    onChange={() => set('sort', option.value)}
                  />
                  {option.label}
                  {option.value === 'nearest' && !hasLocation && (
                    <span className="feed-muted"> (needs your location)</span>
                  )}
                </label>
              ))}
            </div>
          </section>

          <section className="feed-fgroup">
            <h4>Food type</h4>
            <div className="feed-seg">
              {VEG_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={draft.veg === option.value ? 'on' : ''}
                  onClick={() => set('veg', option.value)}
                >
                  {option.value !== 'all' && <VegMark isVeg={option.value === 'veg'} />}
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <section className="feed-fgroup">
            <h4>
              Distance <span className="feed-fgroup-value">{draft.radius_km} km</span>
            </h4>
            <input
              type="range"
              className="feed-range"
              min={1}
              max={MAX_RADIUS_KM}
              value={draft.radius_km}
              disabled={!hasLocation}
              onChange={(event) => set('radius_km', Number(event.target.value))}
              aria-label="Search radius in kilometres"
            />
            <div className="feed-range-ends">
              <span>1 km</span>
              <span>{MAX_RADIUS_KM} km</span>
            </div>
            {!hasLocation && <p className="feed-muted">Set your location to filter by distance.</p>}
          </section>

          <section className="feed-fgroup">
            <h4>Category</h4>
            <div className="feed-chip-list">
              {categories.map((category) => (
                <button
                  key={category.food_category_id}
                  type="button"
                  className={`feed-chip${draft.category_ids.includes(category.food_category_id) ? ' on' : ''}`}
                  aria-pressed={draft.category_ids.includes(category.food_category_id)}
                  onClick={() => set('category_ids', toggle(draft.category_ids, category.food_category_id))}
                >
                  {categoryIcon(category.icon) && <Icon name={categoryIcon(category.icon)!} size="sm" />}
                  {category.name}
                </button>
              ))}
            </div>
            <p className="feed-muted">None selected shows every category.</p>
          </section>

          <section className="feed-fgroup">
            <h4>Availability</h4>
            <Checkbox
              label="Available now (hide fully reserved)"
              checked={draft.available_now}
              onChange={(event) => set('available_now', event.target.checked)}
            />
          </section>

          <section className="feed-fgroup">
            <h4>Exclude allergens</h4>
            <div className="feed-chip-list">
              {allergens.map((allergen) => {
                const on = draft.exclude_allergen_ids.includes(allergen.allergen_id);
                return (
                  <button
                    key={allergen.allergen_id}
                    type="button"
                    className={`feed-chip${on ? ' on feed-chip-exclude' : ''}`}
                    aria-pressed={on}
                    onClick={() =>
                      set('exclude_allergen_ids', toggle(draft.exclude_allergen_ids, allergen.allergen_id))
                    }
                  >
                    {on && <Icon name="x" size="sm" />}
                    {allergen.name}
                  </button>
                );
              })}
            </div>
            <p className="feed-muted">Hides food that lists any of these.</p>
          </section>
        </div>

        <div className="feed-drawer-foot">
          <Button variant="ghost" type="button" onClick={onReset}>
            Reset
          </Button>
          <Button type="button" fullWidth onClick={() => onApply(draft)}>
            Show results
          </Button>
        </div>
      </aside>
    </div>
  );
}
