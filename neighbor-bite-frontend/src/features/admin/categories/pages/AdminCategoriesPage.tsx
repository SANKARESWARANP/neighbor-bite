import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Switch } from '../../../../shared/common-components/Switch/Switch';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { categoryIcon } from '../../../food/utils/categoryIcons';
import { listAdminCategories, reorderCategories, updateCategory } from '../api/adminCategories.api';
import { CategoryEditor } from '../components/CategoryEditor';
import type { AdminCategory } from '../types/adminCategories.types';
import '../../../reservations/pages/Reservations.scss';
import '../../../food/pages/MyFoodPosts.scss';
import '../../users/pages/AdminUsers.scss';
import './AdminCategories.scss';

// /admin/categories (wireframe A03). ?edit=<id> or ?edit=new opens the editor.
export default function AdminCategoriesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const edit = searchParams.get('edit');

  const [categories, setCategories] = useState<AdminCategory[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    listAdminCategories()
      .then((list) => {
        if (!live) return;
        setCategories(list);
        setLoadError(null);
      })
      .catch((err) => {
        if (live) setLoadError(getApiError(err, 'Could not load categories.').message);
      });
    return () => {
      live = false;
    };
  }, [reloads]);

  const editing = edit && edit !== 'new' ? (categories?.find((c) => c.food_category_id === Number(edit)) ?? null) : null;
  const editorOpen = edit === 'new' || editing !== null;

  const openEditor = (value: string | null) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set('edit', value);
        else next.delete('edit');
        return next;
      },
      { replace: true },
    );

  function report(message: string) {
    setNotice(message);
    setActionError(null);
  }

  /** Moves a category one place up or down and saves the whole order. */
  async function move(index: number, by: -1 | 1) {
    if (!categories || busy) return;
    const target = index + by;
    if (target < 0 || target >= categories.length) return;
    const previous = categories;
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    setCategories(next);
    setBusy(true);
    try {
      setCategories(await reorderCategories(next.map((c) => c.food_category_id)));
      report('Order saved. Post food and Find food use it straight away.');
    } catch (err) {
      setCategories(previous);
      const info = getApiError(err, 'Could not save the order.');
      setActionError(info.message);
      // The list changed elsewhere: show the current one.
      if (info.status === 409) setReloads((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(category: AdminCategory, active: boolean) {
    setCategories((list) => list?.map((c) => (c.food_category_id === category.food_category_id ? { ...c, is_active: active } : c)) ?? list);
    try {
      const saved = await updateCategory(category.food_category_id, { is_active: active });
      setCategories((list) => list?.map((c) => (c.food_category_id === saved.food_category_id ? saved : c)) ?? list);
      report(active ? `${saved.name} is active again.` : `${saved.name} is hidden for new posts and in filters.`);
    } catch (err) {
      setCategories((list) =>
        list?.map((c) => (c.food_category_id === category.food_category_id ? { ...c, is_active: category.is_active } : c)) ?? list,
      );
      setActionError(getApiError(err, 'Could not change the category.').message);
    }
  }

  const activeCount = categories?.filter((c) => c.is_active).length ?? 0;

  return (
    <div className="res-page au-page">
      <div className="res-head">
        <div>
          <h1>Food categories</h1>
          <p>
            {categories
              ? `${activeCount} active of ${categories.length} · used in Post food, Find food filters and shelf-life checks`
              : 'Loading…'}
          </p>
        </div>
        <Button size="sm" onClick={() => openEditor('new')} icon={<Icon name="plus" size="sm" />}>
          Add category
        </Button>
      </div>

      {notice && (
        <Alert variant="ok" className="res-gap">
          <div className="res-alert-row">
            <span>{notice}</span>
            <button type="button" className="res-link" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        </Alert>
      )}
      {actionError && (
        <Alert variant="danger" className="res-gap">
          {actionError}
        </Alert>
      )}
      {loadError && (
        <Alert variant="danger" className="res-gap">
          <div className="res-alert-row">
            <span>{loadError}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      <div className={`au-split${editorOpen ? ' has-panel' : ''}`}>
        <div className="au-list">
          {!categories ? (
            !loadError && <div className="res-skeleton tall" aria-busy="true" />
          ) : (
            <section className={`res-card mfp-table-card${busy ? ' au-dim' : ''}`}>
              <div className="mfp-table-wrap">
                <table className="mfp-table ac-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Category</th>
                      <th className="num">Active posts</th>
                      <th className="num">Max shelf life</th>
                      <th>Active</th>
                      <th>
                        <span className="sr-only">Edit</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((category, index) => {
                      const icon = categoryIcon(category.icon);
                      return (
                        <tr
                          key={category.food_category_id}
                          className={`${editing?.food_category_id === category.food_category_id ? 'au-sel' : ''}${
                            category.is_active ? '' : ' ac-off'
                          }`}
                        >
                          <td>
                            <div className="ac-order">
                              <button
                                type="button"
                                onClick={() => move(index, -1)}
                                disabled={index === 0 || busy}
                                aria-label={`Move ${category.name} up`}
                              >
                                <Icon name="up" size="sm" />
                              </button>
                              <button
                                type="button"
                                onClick={() => move(index, 1)}
                                disabled={index === categories.length - 1 || busy}
                                aria-label={`Move ${category.name} down`}
                              >
                                <Icon name="down" size="sm" />
                              </button>
                            </div>
                          </td>
                          <td>
                            <span className="ac-name">
                              <span className="ac-icon">{icon ? <Icon name={icon} size="sm" /> : null}</span>
                              <span>
                                <b>{category.name}</b>
                                {category.description && <small>{category.description}</small>}
                              </span>
                            </span>
                          </td>
                          <td className="num">{category.active_posts}</td>
                          <td className="num">
                            {category.max_shelf_life_hours === null ? 'No limit' : `${category.max_shelf_life_hours} h`}
                          </td>
                          <td>
                            <Switch
                              label={`${category.name} active`}
                              checked={category.is_active}
                              onChange={(event) => toggleActive(category, event.target.checked)}
                            />
                          </td>
                          <td className="right">
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => openEditor(String(category.food_category_id))}
                              aria-label={`Edit ${category.name}`}
                              icon={<Icon name="edit" size="sm" />}
                            >
                              Edit
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <p className="au-muted ac-foot">
            The order here is the order in Post food and the Find food filters. A category with posts can't be deleted, but you can
            deactivate it.
          </p>
        </div>

        {editorOpen && (
          <CategoryEditor
            key={edit ?? 'none'}
            category={editing}
            onClose={() => openEditor(null)}
            onSaved={(saved, message) => {
              setCategories((list) => {
                if (!list) return list;
                const exists = list.some((c) => c.food_category_id === saved.food_category_id);
                return exists ? list.map((c) => (c.food_category_id === saved.food_category_id ? saved : c)) : [...list, saved];
              });
              report(message);
              openEditor(String(saved.food_category_id));
            }}
            onDeleted={(id, message) => {
              setCategories((list) => list?.filter((c) => c.food_category_id !== id) ?? list);
              report(message);
              openEditor(null);
            }}
          />
        )}
      </div>
    </div>
  );
}
