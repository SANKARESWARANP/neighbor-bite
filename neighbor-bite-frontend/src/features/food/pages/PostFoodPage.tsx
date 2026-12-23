import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { Checkbox } from '../../../shared/common-components/Checkbox/Checkbox';
import { Input } from '../../../shared/common-components/Input/Input';
import { Select } from '../../../shared/common-components/Select/Select';
import { Stepper } from '../../../shared/common-components/Stepper/Stepper';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import { getAddresses } from '../../profile/api/profile.api';
import type { Address } from '../../profile/types/profile.types';
import { createFoodPost, getAllergens, getCategories } from '../api/food.api';
import { PhotoPicker, type Photo } from '../components/PhotoPicker';
import type { Allergen, CreatedFoodPost, FoodCategory } from '../types/food.types';
import './PostFoodPage.scss';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 2000;
const MAX_INGREDIENTS = 1000;
const MAX_QUANTITY = 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const UNITS = ['portions', 'packets', 'plates', 'boxes', 'kg', 'pieces', 'loaves'];

interface FormState {
  photos: Photo[];
  title: string;
  categoryId: string;
  isVeg: boolean | null;
  description: string;
  quantity: number;
  unit: string;
  preparedAt: string;
  availableUntil: string;
  ingredients: string;
  allergenIds: number[];
  noAllergens: boolean;
  addressId: string;
  confirmed: boolean;
}

type Field = keyof FormState;
type Errors = Partial<Record<Field, string>>;

/** Date -> "2026-12-23T18:30" in local time, for <input type="datetime-local">. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function emptyForm(addresses: Address[]): FormState {
  const usable = addresses.filter(hasLocation);
  const preferred = usable.find((a) => a.is_default) ?? usable[0];
  return {
    photos: [],
    title: '',
    categoryId: '',
    isVeg: null,
    description: '',
    quantity: 1,
    unit: 'portions',
    preparedAt: toLocalInput(new Date()),
    availableUntil: '',
    ingredients: '',
    allergenIds: [],
    noAllergens: false,
    addressId: preferred ? String(preferred.address_id) : '',
    confirmed: false,
  };
}

function hasLocation(address: Address): boolean {
  return address.latitude != null && address.longitude != null;
}

function addressLabel(address: Address): string {
  const line = [address.address_line, address.city].filter(Boolean).join(', ');
  return address.label ? `${address.label}: ${line}` : line;
}

function validate(form: FormState, category: FoodCategory | undefined, now: number): Errors {
  const errors: Errors = {};

  if (form.photos.length === 0) errors.photos = 'Add at least one photo';

  if (!form.title.trim()) errors.title = 'Food name is required';
  else if (form.title.trim().length > MAX_TITLE) errors.title = `At most ${MAX_TITLE} characters`;
  if (!category) errors.categoryId = 'Choose a category';
  if (form.isVeg === null) errors.isVeg = 'Choose vegetarian or non-vegetarian';
  if (form.description.trim().length > MAX_DESCRIPTION) errors.description = `At most ${MAX_DESCRIPTION} characters`;

  if (!Number.isInteger(form.quantity) || form.quantity < 1 || form.quantity > MAX_QUANTITY) {
    errors.quantity = `Enter a quantity from 1 to ${MAX_QUANTITY}`;
  }

  const prepared = form.preparedAt ? new Date(form.preparedAt).getTime() : null;
  const until = form.availableUntil ? new Date(form.availableUntil).getTime() : null;
  const shelfLife = category?.max_shelf_life_hours ?? null;

  if (prepared !== null && prepared > now + CLOCK_SKEW_MS) {
    errors.preparedAt = "Preparation time can't be in the future";
  } else if (prepared === null && shelfLife) {
    errors.preparedAt = `Required for ${category!.name}`;
  }

  if (until === null) errors.availableUntil = 'Set a collection deadline';
  else if (until <= now) errors.availableUntil = 'The deadline must be in the future';
  else if (prepared !== null && until <= prepared) errors.availableUntil = 'The deadline must be after preparation';
  else if (prepared !== null && shelfLife && until > prepared + shelfLife * HOUR_MS) {
    errors.availableUntil = `${category!.name} can be available for at most ${shelfLife} h after preparation`;
  }

  if (!form.ingredients.trim()) errors.ingredients = 'List the main ingredients';
  else if (form.ingredients.trim().length > MAX_INGREDIENTS) errors.ingredients = `At most ${MAX_INGREDIENTS} characters`;
  if (form.allergenIds.length === 0 && !form.noAllergens) {
    errors.allergenIds = 'Pick the allergens it contains, or "None"';
  }

  if (!form.addressId) errors.addressId = 'Choose a pickup address';
  if (!form.confirmed) errors.confirmed = 'Please confirm the food is safe to share';

  return errors;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export default function PostFoodPage() {
  const [catalog, setCatalog] = useState<{
    categories: FoodCategory[];
    allergens: Allergen[];
    addresses: Address[];
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [form, setForm] = useState<FormState>(() => emptyForm([]));
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [created, setCreated] = useState<CreatedFoodPost | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCategories(), getAllergens(), getAddresses()])
      .then(([categories, allergens, addresses]) => {
        if (cancelled) return;
        setCatalog({ categories, allergens, addresses });
        setForm(emptyForm(addresses));
      })
      .catch((error) => {
        if (!cancelled) setLoadError(getApiError(error, 'Could not load the form.').message);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const category = catalog?.categories.find((c) => String(c.food_category_id) === form.categoryId);

  // Errors show once the user has tried to publish, then update as they fix things.
  const errors: Errors = submitted ? validate(form, category, now) : {};

  function update<K extends Field>(field: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [field]: value }));
    setSubmitError(null);
  }

  function toggleAllergen(id: number) {
    const has = form.allergenIds.includes(id);
    update('allergenIds', has ? form.allergenIds.filter((a) => a !== id) : [...form.allergenIds, id]);
    if (!has) update('noAllergens', false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validate(form, category, Date.now())).length > 0) {
      setSubmitError('Some details need fixing. They are marked below.');
      return;
    }

    setPublishing(true);
    setSubmitError(null);
    try {
      const post = await createFoodPost(
        {
          title: form.title.trim(),
          description: form.description.trim() || null,
          ingredients: form.ingredients.trim() || null,
          category_id: Number(form.categoryId),
          pickup_address_id: Number(form.addressId),
          is_vegetarian: form.isVeg!,
          total_quantity: form.quantity,
          quantity_unit: form.unit,
          prepared_at: form.preparedAt ? new Date(form.preparedAt).toISOString() : null,
          available_until: new Date(form.availableUntil).toISOString(),
          allergen_ids: form.noAllergens ? [] : form.allergenIds,
        },
        form.photos.map((photo) => photo.file),
      );
      form.photos.forEach((photo) => URL.revokeObjectURL(photo.url));
      setCreated(post);
    } catch (error) {
      setSubmitError(getApiError(error, 'Could not publish your post. Please try again.').message);
    } finally {
      setPublishing(false);
    }
  }

  function startOver() {
    setForm(emptyForm(catalog?.addresses ?? []));
    setSubmitted(false);
    setSubmitError(null);
    setCreated(null);
  }

  // ----- Loading, load error and success states -----

  if (loadError) {
    return (
      <div className="post-page">
        <Alert variant="danger">{loadError}</Alert>
        <div className="post-actions-start">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setLoadError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!catalog) {
    return (
      <div className="post-page" aria-busy="true">
        <div className="post-skeleton" />
      </div>
    );
  }

  if (created) {
    return (
      <div className="post-page">
        <Card variant="highlight" className="post-success">
          <div className="post-success-icon">
            <Icon name="check" size="lg" />
          </div>
          <h1>Your food is posted</h1>
          <p>
            <b>{created.title}</b> is now visible to neighbours nearby until{' '}
            {timeFormat.format(new Date(created.available_until))}. We'll notify you when someone reserves it.
          </p>
          <div className="post-success-actions">
            <Button onClick={startOver} icon={<Icon name="plus" size="sm" />}>
              Post more food
            </Button>
            <Link to="/feed" className="btn btn-outline">
              Back to Find food
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  // ----- The form -----

  const usableAddresses = catalog.addresses.filter(hasLocation);
  const coverUrl = form.photos[0]?.url;
  const untilDate = form.availableUntil ? new Date(form.availableUntil) : null;

  const checklist = [
    { label: 'At least 1 photo', done: form.photos.length > 0 },
    { label: 'Name, category and type', done: Boolean(form.title.trim() && category && form.isVeg !== null) },
    { label: 'Quantity and deadline', done: Boolean(form.quantity >= 1 && untilDate && untilDate.getTime() > now) },
    { label: 'Ingredients and allergens', done: Boolean(form.ingredients.trim() && (form.allergenIds.length > 0 || form.noAllergens)) },
    { label: 'Pickup location', done: Boolean(form.addressId) },
    { label: 'Safety declaration', done: form.confirmed },
  ];

  return (
    <div className="post-page">
      <header className="post-head">
        <h1>Post food</h1>
        <p>
          Takes about a minute. Fields marked <span className="req">*</span> are required for food safety.
        </p>
      </header>

      <div className="post-layout">
        <form className="post-form" onSubmit={handleSubmit} noValidate>
          {/* 1 · Photos */}
          <Card
            title={<h2 className="post-card-title">1 · Photos <span className="req">*</span></h2>}
            action={<span className="post-card-note">Up to 5 · JPG, PNG or WebP · 5 MB each</span>}
          >
            <PhotoPicker photos={form.photos} onChange={(photos) => update('photos', photos)} error={errors.photos} />
          </Card>

          {/* 2 · Food details */}
          <Card title={<h2 className="post-card-title">2 · Food details</h2>}>
            <div className="post-fields">
              <div className="post-grid-2">
                <Input
                  label="Food name"
                  required
                  value={form.title}
                  onChange={(e) => update('title', e.target.value)}
                  error={errors.title}
                  maxLength={MAX_TITLE}
                  placeholder="e.g. Veg biryani"
                />
                <Select
                  label="Category"
                  required
                  value={form.categoryId}
                  onChange={(e) => update('categoryId', e.target.value)}
                  error={errors.categoryId}
                  hint={category?.description ?? undefined}
                >
                  <option value="" disabled>
                    Choose a category
                  </option>
                  {catalog.categories.map((c) => (
                    <option key={c.food_category_id} value={c.food_category_id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="post-field">
                <span className="form-label">
                  Food type <span className="req">*</span>
                </span>
                <div className="post-seg" role="radiogroup" aria-label="Food type">
                  {[true, false].map((veg) => (
                    <button
                      key={String(veg)}
                      type="button"
                      role="radio"
                      aria-checked={form.isVeg === veg}
                      className={form.isVeg === veg ? 'on' : ''}
                      onClick={() => update('isVeg', veg)}
                    >
                      <VegMark isVeg={veg} />
                      {veg ? 'Vegetarian' : 'Non-vegetarian'}
                    </button>
                  ))}
                </div>
                {errors.isVeg && <p className="post-error">{errors.isVeg}</p>}
              </div>

              <Textarea
                label="Description"
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                error={errors.description}
                maxLength={MAX_DESCRIPTION}
                placeholder="What is it, how is it packed, how many people does it serve?"
              />
            </div>
          </Card>

          {/* 3 · Quantity & timing */}
          <Card title={<h2 className="post-card-title">3 · Quantity &amp; timing</h2>}>
            <div className="post-grid-2">
              <div className="post-field">
                <span className="form-label">
                  Quantity <span className="req">*</span>
                </span>
                <div className="post-quantity">
                  <Stepper
                    value={form.quantity}
                    onChange={(value) => update('quantity', value)}
                    min={1}
                    max={MAX_QUANTITY}
                  />
                  <Select
                    aria-label="Unit"
                    value={form.unit}
                    onChange={(e) => update('unit', e.target.value)}
                    options={UNITS.map((unit) => ({ value: unit, label: unit }))}
                  />
                </div>
                {errors.quantity && <p className="post-error">{errors.quantity}</p>}
              </div>

              <Input
                label="Prepared at"
                type="datetime-local"
                required={Boolean(category?.max_shelf_life_hours)}
                value={form.preparedAt}
                max={toLocalInput(new Date(now))}
                onChange={(e) => update('preparedAt', e.target.value)}
                error={errors.preparedAt}
                hint={category?.max_shelf_life_hours ? undefined : 'Optional for this category'}
              />

              <Input
                label="Available until (collection deadline)"
                type="datetime-local"
                required
                value={form.availableUntil}
                min={toLocalInput(new Date(now))}
                onChange={(e) => update('availableUntil', e.target.value)}
                error={errors.availableUntil}
                hint={
                  category?.max_shelf_life_hours
                    ? `Must be in the future, and at most ${category.max_shelf_life_hours} h after preparation.`
                    : 'Must be in the future.'
                }
              />
            </div>
          </Card>

          {/* 4 · Food safety */}
          <Card title={<h2 className="post-card-title">4 · Food safety</h2>}>
            <div className="post-fields">
              <Textarea
                label="Ingredients"
                required
                value={form.ingredients}
                onChange={(e) => update('ingredients', e.target.value)}
                error={errors.ingredients}
                maxLength={MAX_INGREDIENTS}
                placeholder="e.g. Basmati rice, carrot, beans, peas, onion, spices, ghee, cashew"
              />

              <div className="post-field">
                <span className="form-label">
                  Known allergens <span className="req">*</span>
                </span>
                <div className="post-chips">
                  {catalog.allergens.map((allergen) => {
                    const on = form.allergenIds.includes(allergen.allergen_id);
                    return (
                      <button
                        key={allergen.allergen_id}
                        type="button"
                        className={`post-chip ${on ? 'on' : ''}`}
                        aria-pressed={on}
                        onClick={() => toggleAllergen(allergen.allergen_id)}
                      >
                        {allergen.name}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`post-chip ${form.noAllergens ? 'on' : ''}`}
                    aria-pressed={form.noAllergens}
                    onClick={() => {
                      update('noAllergens', !form.noAllergens);
                      if (!form.noAllergens) update('allergenIds', []);
                    }}
                  >
                    None
                  </button>
                </div>
                {errors.allergenIds && <p className="post-error">{errors.allergenIds}</p>}
              </div>

              <Checkbox
                label="I confirm this food was prepared and stored hygienically, is fit to eat, and that the details above are accurate."
                checked={form.confirmed}
                onChange={(e) => update('confirmed', e.target.checked)}
                error={errors.confirmed}
              />
            </div>
          </Card>

          {/* 5 · Pickup */}
          <Card title={<h2 className="post-card-title">5 · Pickup</h2>}>
            <div className="post-fields">
              {usableAddresses.length === 0 ? (
                <Alert variant="warn">
                  You need a saved address with your location to post food.{' '}
                  <Link to="/profile" className="post-link">
                    Add one in Profile → Saved addresses
                  </Link>{' '}
                  using "Use my current location", then come back.
                </Alert>
              ) : (
                <Select
                  label="Pickup address"
                  required
                  value={form.addressId}
                  onChange={(e) => update('addressId', e.target.value)}
                  error={errors.addressId}
                  hint="Others see only the approximate area (about 1 km) until they reserve."
                >
                  <option value="" disabled>
                    Choose an address
                  </option>
                  {catalog.addresses.map((address) => (
                    <option key={address.address_id} value={address.address_id} disabled={!hasLocation(address)}>
                      {addressLabel(address)}
                      {hasLocation(address) ? '' : ' (no location set)'}
                    </option>
                  ))}
                </Select>
              )}
              {usableAddresses.length > 0 && usableAddresses.length < catalog.addresses.length && (
                <p className="post-hint">
                  Addresses without a location can't be used.{' '}
                  <Link to="/profile" className="post-link">
                    Add a location in Profile
                  </Link>
                  .
                </p>
              )}
            </div>
          </Card>

          {submitError && <Alert variant="danger">{submitError}</Alert>}

          <div className="post-actions">
            <Link to="/feed" className="btn btn-ghost">
              Discard
            </Link>
            <Button type="submit" size="lg" isLoading={publishing}>
              Publish food post
            </Button>
          </div>
        </form>

        {/* ----- Live preview and checklist ----- */}
        <aside className="post-side">
          <span className="post-side-label">Live preview</span>
          <div className="post-preview">
            <div className="post-preview-img">
              {coverUrl ? <img src={coverUrl} alt="" /> : <Icon name="camera" size="lg" />}
            </div>
            <div className="post-preview-body">
              <div className="post-preview-title">
                {form.isVeg !== null && <VegMark isVeg={form.isVeg} />}
                <b>{form.title.trim() || 'Food name'}</b>
              </div>
              <div className="post-preview-meta">
                {category?.name ?? 'Category'} · {form.quantity} {form.unit}
              </div>
              <div className="post-preview-meta">
                {untilDate ? `Until ${timeFormat.format(untilDate)}` : 'Collection deadline'}
              </div>
            </div>
          </div>

          <Card className="post-checklist">
            <h3>Ready to publish?</h3>
            <ul>
              {checklist.map((item) => (
                <li key={item.label} className={item.done ? 'done' : ''}>
                  <Icon name={item.done ? 'check-c' : 'dot'} size="sm" />
                  {item.label}
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
