import { useState, type FormEvent } from 'react';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Input } from '../../../../shared/common-components/Input/Input';
import { Modal } from '../../../../shared/common-components/Modal/Modal';
import { Switch } from '../../../../shared/common-components/Switch/Switch';
import { Textarea } from '../../../../shared/common-components/Textarea/Textarea';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { CATEGORY_ICONS } from '../../../food/utils/categoryIcons';
import { createCategory, deleteCategory, updateCategory } from '../api/adminCategories.api';
import type { AdminCategory, CategoryInput } from '../types/adminCategories.types';

const DESCRIPTION_MAX = 500;
const MAX_SHELF_HOURS = 24 * 30;

interface CategoryEditorProps {
  /** null = adding a new category */
  category: AdminCategory | null;
  onSaved: (category: AdminCategory, message: string) => void;
  onDeleted: (id: number, message: string) => void;
  onClose: () => void;
}

interface Draft {
  name: string;
  description: string;
  icon: string | null;
  limited: boolean;
  hours: string;
  is_active: boolean;
}

function draftOf(category: AdminCategory | null): Draft {
  return {
    name: category?.name ?? '',
    description: category?.description ?? '',
    icon: category?.icon ?? null,
    limited: category ? category.max_shelf_life_hours !== null : true,
    hours: category?.max_shelf_life_hours != null ? String(category.max_shelf_life_hours) : '24',
    is_active: category?.is_active ?? true,
  };
}

// The right-hand panel on /admin/categories: add or edit one category.
export function CategoryEditor({ category, onSaved, onDeleted, onClose }: CategoryEditorProps) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(category));
  const [errors, setErrors] = useState<{ name?: string; hours?: string }>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setError(null);
  };

  function validate(): CategoryInput | null {
    const next: typeof errors = {};
    const name = draft.name.trim().replace(/\s+/g, ' ');
    if (!name) next.name = 'Enter a name.';
    const hours = Number(draft.hours);
    if (draft.limited && (!Number.isInteger(hours) || hours < 1 || hours > MAX_SHELF_HOURS)) {
      next.hours = `Enter whole hours from 1 to ${MAX_SHELF_HOURS}.`;
    }
    setErrors(next);
    if (Object.keys(next).length) return null;
    return {
      name,
      description: draft.description.trim() || null,
      icon: draft.icon,
      max_shelf_life_hours: draft.limited ? hours : null,
      is_active: draft.is_active,
    };
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const input = validate();
    if (!input) return;
    setSaving(true);
    setError(null);
    try {
      if (category) {
        const saved = await updateCategory(category.food_category_id, input);
        onSaved(saved, `${saved.name} saved.`);
      } else {
        const saved = await createCategory(input);
        onSaved(saved, `${saved.name} added at the end of the list.`);
      }
    } catch (err) {
      setError(getApiError(err, 'Could not save the category.').message);
    } finally {
      setSaving(false);
    }
  }

  const shelfChanged =
    category !== null && (draft.limited ? Number(draft.hours) : null) !== category.max_shelf_life_hours;
  const deactivating = category?.is_active && !draft.is_active;

  return (
    <aside className="res-card ac-panel" aria-label={category ? `Edit ${category.name}` : 'Add a category'}>
      <div className="ac-panel-head">
        <h2>{category ? 'Edit category' : 'Add category'}</h2>
        {category && <span className="au-id">id {category.food_category_id}</span>}
        <button type="button" className="au-close" onClick={onClose} aria-label="Close editor">
          <Icon name="x" size="sm" />
        </button>
      </div>

      <form className="ac-form" onSubmit={save} noValidate>
        <Input
          label="Name"
          required
          maxLength={100}
          value={draft.name}
          onChange={(event) => set('name', event.target.value)}
          error={errors.name}
        />

        <div className="au-field">
          <span className="au-label" id="ac-icon-label">
            Icon
          </span>
          <div className="ac-icons" role="radiogroup" aria-labelledby="ac-icon-label">
            {CATEGORY_ICONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={draft.icon === option.value}
                className={draft.icon === option.value ? 'on' : ''}
                title={option.label}
                aria-label={option.label}
                onClick={() => set('icon', draft.icon === option.value ? null : option.value)}
              >
                <Icon name={option.value} size="sm" />
              </button>
            ))}
          </div>
        </div>

        <div className="au-field">
          <div className="ac-switch-row">
            <span>
              <span className="au-label">Limit shelf life after preparation</span>
              <small>Off for food with a printed expiry date, like packaged food.</small>
            </span>
            <Switch label="Limit shelf life" checked={draft.limited} onChange={(event) => set('limited', event.target.checked)} />
          </div>
          {draft.limited && (
            <div className="ac-hours">
              <Input
                type="number"
                aria-label="Maximum hours after preparation"
                min={1}
                max={MAX_SHELF_HOURS}
                step={1}
                value={draft.hours}
                onChange={(event) => set('hours', event.target.value)}
                error={errors.hours}
              />
              <span>hours. Posts can't set a deadline later than this.</span>
            </div>
          )}
          {shelfChanged && category && category.active_posts > 0 && (
            <small className="ac-note">Applies to new posts and edits. The {category.active_posts} active posts keep their deadline.</small>
          )}
        </div>

        <Textarea
          label="Description and safety guidance"
          hint={`Shown under the category on Post food. ${draft.description.length}/${DESCRIPTION_MAX}`}
          rows={3}
          maxLength={DESCRIPTION_MAX}
          placeholder="e.g. Eat within 2 hours of pickup or refrigerate immediately."
          value={draft.description}
          onChange={(event) => set('description', event.target.value)}
        />

        <div className="ac-switch-row">
          <span>
            <span className="au-label">Active</span>
            <small>Inactive categories are hidden for new posts and in Find food filters.</small>
          </span>
          <Switch label="Active" checked={draft.is_active} onChange={(event) => set('is_active', event.target.checked)} />
        </div>
        {deactivating && category!.active_posts > 0 && (
          <Alert variant="warn">
            {category!.active_posts} active post{category!.active_posts === 1 ? ' keeps' : 's keep'} this category until they
            close. Nobody can choose it for new posts.
          </Alert>
        )}

        {error && <Alert variant="danger">{error}</Alert>}

        <div className="au-actions">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            {category ? 'Discard' : 'Cancel'}
          </Button>
          <Button type="submit" variant="primary" isLoading={saving}>
            {category ? 'Save category' : 'Add category'}
          </Button>
        </div>

        {category &&
          (category.total_posts === 0 ? (
            <button type="button" className="ac-delete" onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size="sm" />
              Delete this category
            </button>
          ) : (
            <p className="au-muted">
              {category.total_posts} post{category.total_posts === 1 ? ' uses' : 's use'} this category, so it can't be deleted. You can
              deactivate it instead.
            </p>
          ))}
      </form>

      {confirmDelete && category && (
        <DeleteDialog category={category} onClose={() => setConfirmDelete(false)} onDeleted={onDeleted} />
      )}
    </aside>
  );
}

function DeleteDialog({
  category,
  onClose,
  onDeleted,
}: {
  category: AdminCategory;
  onClose: () => void;
  onDeleted: (id: number, message: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await deleteCategory(category.food_category_id);
      onDeleted(category.food_category_id, `${category.name} deleted.`);
    } catch (err) {
      setDeleting(false);
      setError(getApiError(err, 'Could not delete the category.').message);
    }
  }

  return (
    <Modal
      isOpen
      onClose={deleting ? () => {} : onClose}
      iconVariant="danger"
      title={`Delete ${category.name}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={deleting}>
            Keep it
          </Button>
          <Button variant="danger" onClick={remove} isLoading={deleting}>
            Delete
          </Button>
        </>
      }
    >
      <div className="au-dialog">
        <p>No post has used this category, so nothing else changes. This can't be undone.</p>
        {error && <Alert variant="danger">{error}</Alert>}
      </div>
    </Modal>
  );
}
