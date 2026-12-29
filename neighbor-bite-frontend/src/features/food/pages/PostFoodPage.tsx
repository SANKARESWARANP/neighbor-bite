import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { Checkbox } from '../../../shared/common-components/Checkbox/Checkbox';
import { Input } from '../../../shared/common-components/Input/Input';
import { Select } from '../../../shared/common-components/Select/Select';
import { Stepper } from '../../../shared/common-components/Stepper/Stepper';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { VegMark } from '../../../shared/common-components/VegMark/VegMark';
import { useConfig } from '../../../shared/config/ConfigContext';
import { Icon } from '../../../shared/icons/Icon';
import { fileUrl } from '../../../shared/utils/api/client';
import { getApiError } from '../../../shared/utils/api/errors';
import { getAddresses } from '../../profile/api/profile.api';
import type { Address } from '../../profile/types/profile.types';
import { createFoodPost, getAllergens, getCategories, getManagedFoodPost, updateFoodPost } from '../api/food.api';
import { suggestFoodWithAi } from '../../assistant/api/ai.api';
import { PhotoPicker, type Photo } from '../components/PhotoPicker';
import type { Allergen, CreatedFoodPost, FoodCategory, FoodPostChanges, ManagedFoodPost } from '../types/food.types';
import { releasePhoto } from '../utils/photos';
import './PostFoodPage.scss';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 2000;
const MAX_INGREDIENTS = 1000;
const MAX_QUANTITY = 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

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

async function fileToSmallJpegBase64(file: File): Promise<{ base64: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  return { base64: dataUrl.split(',')[1] ?? '', mime: 'image/jpeg' };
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

/** The edit form starts with the post as it is now. */
function formFromPost(post: ManagedFoodPost): FormState {
  return {
    photos: post.images.map((image) => ({
      id: `e${image.food_image_id}`,
      imageId: image.food_image_id,
      url: fileUrl(image.image_url),
    })),
    title: post.title,
    categoryId: post.category ? String(post.category.food_category_id) : '',
    isVeg: post.is_vegetarian,
    description: post.description ?? '',
    quantity: post.quantities.total,
    unit: post.quantity_unit,
    preparedAt: post.prepared_at ? toLocalInput(new Date(post.prepared_at)) : '',
    availableUntil: toLocalInput(new Date(post.available_until)),
    ingredients: post.ingredients ?? '',
    allergenIds: post.allergens.map((a) => a.allergen_id),
    noAllergens: post.allergens.length === 0,
    addressId: String(post.pickup_address_id),
    // Declared when the post was published.
    confirmed: true,
  };
}

function hasLocation(address: Address): boolean {
  return address.latitude != null && address.longitude != null;
}

function addressLabel(address: Address): string {
  const line = [address.address_line, address.city].filter(Boolean).join(', ');
  return address.label ? `${address.label}: ${line}` : line;
}

// Mirrors the server's rules (food.service.ts, food_edit.service.ts) so problems show before saving.
// minMinutes: how far ahead a new post's deadline must be (0 = any time in the future).
function validate(
  form: FormState,
  category: FoodCategory | undefined,
  now: number,
  minMinutes: number,
  original?: ManagedFoodPost,
): Errors {
  const errors: Errors = {};
  const rules = original?.edit_rules;
  const locked = rules?.safety_locked ?? false;

  if (form.photos.length === 0) errors.photos = 'Add at least one photo';

  if (!form.title.trim()) errors.title = 'Food name is required';
  else if (form.title.trim().length > MAX_TITLE) errors.title = `At most ${MAX_TITLE} characters`;
  if (!category) errors.categoryId = 'Choose a category';
  if (form.isVeg === null) errors.isVeg = 'Choose vegetarian or non-vegetarian';
  if (form.description.trim().length > MAX_DESCRIPTION) errors.description = `At most ${MAX_DESCRIPTION} characters`;

  const minQuantity = rules?.min_quantity ?? 1;
  if (!Number.isInteger(form.quantity) || form.quantity < 1 || form.quantity > MAX_QUANTITY) {
    errors.quantity = `Enter a quantity from 1 to ${MAX_QUANTITY}`;
  } else if (form.quantity < minQuantity) {
    errors.quantity = `Must be at least ${minQuantity} (${original!.quantities.reserved} reserved + ${original!.quantities.collected} collected)`;
  }

  const prepared = form.preparedAt ? new Date(form.preparedAt).getTime() : null;
  const until = form.availableUntil ? new Date(form.availableUntil).getTime() : null;
  const shelfLife = category?.max_shelf_life_hours ?? null;

  if (!locked) {
    if (prepared !== null && prepared > now + CLOCK_SKEW_MS) {
      errors.preparedAt = "Preparation time can't be in the future";
    } else if (prepared === null && shelfLife) {
      errors.preparedAt = `Required for ${category!.name}`;
    }
  }

  if (until === null) errors.availableUntil = 'Set a collection deadline';
  else if (until <= now) errors.availableUntil = 'The deadline must be in the future';
  else if (!original && until < now + (minMinutes - 1) * MINUTE_MS) {
    errors.availableUntil = `The deadline must be at least ${minMinutes} minutes from now`;
  }
  else if (prepared !== null && until <= prepared) errors.availableUntil = 'The deadline must be after preparation';
  else if (prepared !== null && shelfLife && until > prepared + shelfLife * HOUR_MS) {
    errors.availableUntil = `${category!.name} can be available for at most ${shelfLife} h after preparation`;
  } else if (
    original &&
    !rules!.deadline_can_move_earlier &&
    form.availableUntil < toLocalInput(new Date(original.available_until))
  ) {
    errors.availableUntil = 'People have active reservations, so the deadline can only be extended';
  }

  // Locked fields can't be changed, so there is nothing to check.
  if (!locked) {
    if (!form.ingredients.trim()) errors.ingredients = 'List the main ingredients';
    else if (form.ingredients.trim().length > MAX_INGREDIENTS) errors.ingredients = `At most ${MAX_INGREDIENTS} characters`;
    if (form.allergenIds.length === 0 && !form.noAllergens) {
      errors.allergenIds = 'Pick the allergens it contains, or "None"';
    }
  }

  if (!form.addressId) errors.addressId = 'Choose a pickup address';
  if (!original && !form.confirmed) errors.confirmed = 'Please confirm the food is safe to share';

  return errors;
}

/** Only what differs from the post as it was loaded. Times are compared to the minute, like the inputs. */
function changesFrom(form: FormState, post: ManagedFoodPost): FoodPostChanges {
  const changes: FoodPostChanges = {};
  const title = form.title.trim();
  if (title !== post.title) changes.title = title;
  const description = form.description.trim() || null;
  if (description !== (post.description ?? null)) changes.description = description;
  const ingredients = form.ingredients.trim() || null;
  if (ingredients !== (post.ingredients ?? null)) changes.ingredients = ingredients;
  if (Number(form.categoryId) !== post.category?.food_category_id) changes.category_id = Number(form.categoryId);
  if (Number(form.addressId) !== post.pickup_address_id) changes.pickup_address_id = Number(form.addressId);
  if (form.isVeg !== post.is_vegetarian) changes.is_vegetarian = form.isVeg!;
  if (form.quantity !== post.quantities.total) changes.total_quantity = form.quantity;
  if (form.unit !== post.quantity_unit) changes.quantity_unit = form.unit;

  const preparedBefore = post.prepared_at ? toLocalInput(new Date(post.prepared_at)) : '';
  if (form.preparedAt !== preparedBefore) {
    changes.prepared_at = form.preparedAt ? new Date(form.preparedAt).toISOString() : null;
  }
  if (form.availableUntil !== toLocalInput(new Date(post.available_until))) {
    changes.available_until = new Date(form.availableUntil).toISOString();
  }

  const allergens = form.noAllergens ? [] : form.allergenIds;
  const before = post.allergens.map((a) => a.allergen_id);
  if ([...allergens].sort().join() !== [...before].sort().join()) changes.allergen_ids = allergens;
  return changes;
}

/** The new photo order ("e12" keeps photo 12, "u0" is the first new file), or null when unchanged. */
function photoChanges(photos: Photo[], post: ManagedFoodPost) {
  const files: File[] = [];
  const order = photos.map((photo) => {
    if (photo.imageId) return `e${photo.imageId}`;
    files.push(photo.file!);
    return `u${files.length - 1}`;
  });
  const before = post.images.map((image) => `e${image.food_image_id}`);
  return order.join() === before.join() ? null : { order, files };
}

const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

// /post-food creates a post; /my/posts/:id/edit edits one. Keyed so another post starts fresh.
export default function PostFoodPage() {
  const { id } = useParams();
  const editId = id !== undefined && /^\d+$/.test(id) ? Number(id) : null;
  if (id !== undefined && editId === null) return <EditUnavailable title="Food post not found" />;
  return <PostFoodForm key={editId ?? 'new'} editId={editId} />;
}

function EditUnavailable({ title, text }: { title: string; text?: string }) {
  return (
    <div className="post-page">
      <Alert variant="warn">
        <div>
          <b>{title}</b>
          {text && <p>{text}</p>}
        </div>
      </Alert>
      <div className="post-actions-start">
        <Link to="/my/posts" className="btn btn-outline btn-sm">
          Back to my food posts
        </Link>
      </div>
    </div>
  );
}

function PostFoodForm({ editId }: { editId: number | null }) {
  const { config } = useConfig();
  const minMinutes = config.min_minutes_before_deadline;
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<{
    categories: FoodCategory[];
    allergens: Allergen[];
    addresses: Address[];
    /** The post being edited, as it was loaded. */
    original: ManagedFoodPost | null;
  } | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [form, setForm] = useState<FormState>(() => emptyForm([]));
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedFoodPost | null>(null);
  // The clock for deadline checks, refreshed every 30 s so they stay current.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCategories(), getAllergens(), getAddresses(), editId ? getManagedFoodPost(editId) : null])
      .then(([categories, allergens, addresses, original]) => {
        if (cancelled) return;
        setCatalog({ categories, allergens, addresses, original });
        setForm(original ? formFromPost(original) : emptyForm(addresses));
      })
      .catch((error) => {
        if (cancelled) return;
        const info = getApiError(error, editId ? 'Could not load this post.' : 'Could not load the form.');
        setLoadError({ message: info.message, notFound: info.status === 404 });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, editId]);

  const original = catalog?.original ?? null;
  const editing = original !== null;
  const locked = original?.edit_rules.safety_locked ?? false;
  const category = catalog?.categories.find((c) => String(c.food_category_id) === form.categoryId);

  // Errors show once the user has tried to publish, then update as they fix things.
  const errors: Errors = submitted ? validate(form, category, now, minMinutes, original ?? undefined) : {};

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
    if (Object.keys(validate(form, category, Date.now(), minMinutes, original ?? undefined)).length > 0) {
      setSubmitError('Some details need fixing. They are marked below.');
      return;
    }

    setPublishing(true);
    setSubmitError(null);
    try {
      if (original) {
        await saveChanges(original);
      } else {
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
          form.photos.map((photo) => photo.file!),
        );
        form.photos.forEach(releasePhoto);
        setCreated(post);
      }
    } catch (error) {
      setSubmitError(
        getApiError(error, editing ? 'Could not save your changes. Please try again.' : 'Could not publish your post. Please try again.')
          .message,
      );
    } finally {
      setPublishing(false);
    }
  }

  async function saveChanges(post: ManagedFoodPost) {
    const changes = changesFrom(form, post);
    const photos = photoChanges(form.photos, post);
    const back = `/my/posts/${post.food_post_id}`;
    if (Object.keys(changes).length === 0 && !photos) {
      navigate(back, { state: { notice: 'Nothing was changed.' } });
      return;
    }
    const result = await updateFoodPost(post.food_post_id, changes, photos ?? undefined);
    const notified =
      result.notified > 0
        ? ` ${result.notified} receiver${result.notified === 1 ? ' was' : 's were'} notified about the new ${[
            changes.pickup_address_id !== undefined && 'pickup location',
            changes.available_until !== undefined && 'deadline',
          ]
            .filter(Boolean)
            .join(' and ')}.`
        : '';
    navigate(back, { state: { notice: `Changes saved.${notified}` } });
  }

  function startOver() {
    setForm(emptyForm(catalog?.addresses ?? []));
    setSubmitted(false);
    setSubmitError(null);
    setCreated(null);
  }

  // ----- Loading, load error and success states -----

  if (loadError) {
    if (loadError.notFound) return <EditUnavailable title="Food post not found" text="It may belong to another account, or the link is wrong." />;
    return (
      <div className="post-page">
        <Alert variant="danger">{loadError.message}</Alert>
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

  if (original && !original.can_edit) {
    return (
      <EditUnavailable
        title="This post can't be edited"
        text="Completed, cancelled and expired posts are read-only."
      />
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
            <Link to="/my/posts" className="btn btn-outline">
              View my posts
            </Link>
            <Link to="/feed" className="btn btn-ghost">
              Back to Find food
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  async function handleAiAutofill() {
    if (aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const firstFile = form.photos.find((p) => p.file)?.file;
      const img = firstFile ? await fileToSmallJpegBase64(firstFile) : null;
      const suggestion = await suggestFoodWithAi({
        ...(form.title.trim() ? { title: form.title.trim() } : {}),
        ...(img ? { image_base64: img.base64, mime_type: img.mime } : {}),
      });

      setForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : suggestion.title,
        description: suggestion.description || prev.description,
        ingredients: suggestion.ingredients || prev.ingredients,
        isVeg: prev.isVeg !== null ? prev.isVeg : suggestion.is_vegetarian,
        categoryId: !locked && !prev.categoryId && suggestion.category_id ? String(suggestion.category_id) : prev.categoryId,
        allergenIds: suggestion.allergen_ids.length > 0 ? suggestion.allergen_ids : prev.allergenIds,
        noAllergens: suggestion.allergen_ids.length > 0 ? false : prev.noAllergens,
      }));
    } catch (err) {
      setAiError(getApiError(err, 'Could not auto-fill food details.').message);
    } finally {
      setAiBusy(false);
    }
  }

  // ----- The form -----

  const usableAddresses = catalog.addresses.filter(hasLocation);
  const coverUrl = form.photos[0]?.url;
  const untilDate = form.availableUntil ? new Date(form.availableUntil) : null;
  const units = UNITS.includes(form.unit) ? UNITS : [form.unit, ...UNITS];
  const backTo = original ? `/my/posts/${original.food_post_id}` : '/feed';

  // A post made when more photos were allowed can keep the ones it has.
  const maxPhotos = Math.max(config.max_photos, original?.images.length ?? 0);
  const canAutofill =
    (config.ai.photo_recognition && form.photos.some((p) => p.file)) || (config.ai.descriptions && Boolean(form.title.trim()));

  const checklist = [
    { label: 'At least 1 photo', done: form.photos.length > 0 },
    { label: 'Name, category and type', done: Boolean(form.title.trim() && category && form.isVeg !== null) },
    { label: 'Quantity and deadline', done: Boolean(form.quantity >= 1 && untilDate && untilDate.getTime() > now) },
    { label: 'Ingredients and allergens', done: Boolean(form.ingredients.trim() && (form.allergenIds.length > 0 || form.noAllergens)) },
    { label: 'Pickup location', done: Boolean(form.addressId) },
    ...(editing ? [] : [{ label: 'Safety declaration', done: form.confirmed }]),
  ];

  const pending = original?.pending_pickups ?? 0;
  const lockNote = locked ? <span className="post-card-note">Locked once someone has reserved</span> : undefined;

  return (
    <div className="post-page">
      {original && (
        <nav className="post-crumbs" aria-label="Breadcrumb">
          <Link to="/my/posts">My food posts</Link>
          <Icon name="right" size="sm" />
          <Link to={backTo}>{original.title}</Link>
          <Icon name="right" size="sm" />
          <span>Edit</span>
        </nav>
      )}
      <header className="post-head">
        <h1>{editing ? 'Edit food post' : 'Post food'}</h1>
        <p>
          {editing ? (
            'Changes are visible immediately. Receivers with active reservations are notified if the pickup location or deadline changes.'
          ) : (
            <>
              Takes about a minute. Fields marked <span className="req">*</span> are required for food safety.
            </>
          )}
        </p>
      </header>

      {original && locked && (
        <Alert variant="info" className="post-edit-note">
          This post has {pending} active reservation{pending === 1 ? '' : 's'} ({original.quantities.reserved}{' '}
          {original.quantity_unit}) and {original.quantities.collected} collected. You can't reduce the quantity below{' '}
          <b>{original.edit_rules.min_quantity}</b>.
          {pending > 0 && ` If you change the pickup location or deadline, the ${pending === 1 ? 'receiver' : `${pending} receivers`} will be notified.`}
        </Alert>
      )}

      <div className="post-layout">
        <form className="post-form" onSubmit={handleSubmit} noValidate>
          {/* 1 · Photos */}
          <Card
            title={<h2 className="post-card-title">1 · Photos <span className="req">*</span></h2>}
            action={<span className="post-card-note">Up to {maxPhotos} · JPG, PNG or WebP · {config.max_image_mb} MB each</span>}
          >
            <PhotoPicker
              photos={form.photos}
              onChange={(photos) => update('photos', photos)}
              error={errors.photos}
              max={maxPhotos}
            />
          </Card>

          {/* 2 · Food details */}
          <Card
            title={<h2 className="post-card-title">2 · Food details</h2>}
            action={
              (config.ai.photo_recognition || config.ai.descriptions) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  icon={<Icon name="sparkles" size="sm" />}
                  disabled={aiBusy || !canAutofill}
                  onClick={handleAiAutofill}
                >
                  {aiBusy ? 'Analyzing…' : 'Auto-fill with AI'}
                </Button>
              )
            }
          >
            {aiError && (
              <Alert variant="danger" className="res-gap-bot">
                {aiError}
              </Alert>
            )}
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
                  disabled={locked}
                  hint={locked ? "Can't be changed after someone has reserved" : (category?.description ?? undefined)}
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
                      disabled={locked}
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
                    min={original?.edit_rules.min_quantity ?? 1}
                    max={MAX_QUANTITY}
                  />
                  <Select
                    aria-label="Unit"
                    value={form.unit}
                    disabled={locked}
                    onChange={(e) => update('unit', e.target.value)}
                    options={units.map((unit) => ({ value: unit, label: unit }))}
                  />
                </div>
                {errors.quantity ? (
                  <p className="post-error">{errors.quantity}</p>
                ) : (
                  original &&
                  original.edit_rules.min_quantity > 1 && (
                    <p className="post-hint">
                      At least {original.edit_rules.min_quantity} ({original.quantities.reserved} reserved +{' '}
                      {original.quantities.collected} collected).
                    </p>
                  )
                )}
              </div>

              <Input
                label="Prepared at"
                type="datetime-local"
                required={Boolean(category?.max_shelf_life_hours)}
                value={form.preparedAt}
                max={toLocalInput(new Date(now))}
                disabled={locked}
                onChange={(e) => update('preparedAt', e.target.value)}
                error={errors.preparedAt}
                hint={
                  locked
                    ? "Can't be changed after someone has reserved"
                    : category?.max_shelf_life_hours
                      ? undefined
                      : 'Optional for this category'
                }
              />

              <Input
                label="Available until (collection deadline)"
                type="datetime-local"
                required
                value={form.availableUntil}
                min={
                  original && !original.edit_rules.deadline_can_move_earlier
                    ? toLocalInput(new Date(Math.max(now, new Date(original.available_until).getTime())))
                    : toLocalInput(new Date(now))
                }
                onChange={(e) => update('availableUntil', e.target.value)}
                error={errors.availableUntil}
                hint={[
                  original && !original.edit_rules.deadline_can_move_earlier
                    ? 'Can be extended, not moved earlier, while people have reservations.'
                    : !original && minMinutes > 0
                      ? `Must be at least ${minMinutes} minutes from now.`
                      : 'Must be in the future.',
                  category?.max_shelf_life_hours ? `At most ${category.max_shelf_life_hours} h after preparation.` : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
            </div>
          </Card>

          {/* 4 · Food safety */}
          <Card title={<h2 className="post-card-title">4 · Food safety</h2>} action={lockNote}>
            <div className="post-fields">
              {locked && (
                <p className="post-hint">
                  Food type, preparation time, ingredients and allergens can't be changed after someone has reserved. If
                  they're wrong, cancel the post and create a new one.
                </p>
              )}
              <Textarea
                label="Ingredients"
                required={!locked}
                value={form.ingredients}
                disabled={locked}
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
                        disabled={locked}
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
                    disabled={locked}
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

              {!editing && (
                <Checkbox
                  label="I confirm this food was prepared and stored hygienically, is fit to eat, and that the details above are accurate."
                  checked={form.confirmed}
                  onChange={(e) => update('confirmed', e.target.checked)}
                  error={errors.confirmed}
                />
              )}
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
                  hint={
                    editing && pending > 0
                      ? 'Changing it notifies the people who have reserved.'
                      : 'Others see only the approximate area (about 1 km) until they reserve.'
                  }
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
            <Link to={backTo} className="btn btn-ghost">
              {editing ? 'Cancel' : 'Discard'}
            </Link>
            <Button type="submit" size="lg" isLoading={publishing}>
              {editing ? 'Save changes' : 'Publish food post'}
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
            <h3>{editing ? 'Ready to save?' : 'Ready to publish?'}</h3>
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
