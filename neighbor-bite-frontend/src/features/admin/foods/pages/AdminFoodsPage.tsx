import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Input } from '../../../../shared/common-components/Input/Input';
import { StatusBadge } from '../../../../shared/common-components/StatusBadge/StatusBadge';
import { VegMark } from '../../../../shared/common-components/VegMark/VegMark';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { listAdminFoods } from '../api/adminFoods.api';
import { FoodPostPanel } from '../components/FoodPostPanel';
import type { AdminFoodList, AdminFoodRow, FoodListParams } from '../types/adminFoods.types';
import { deadline, FILTERS, isFilter } from '../utils/labels';
import '../../../reservations/pages/Reservations.scss';
import '../../../food/pages/MyFoodPosts.scss';
import '../../users/pages/AdminUsers.scss';
import './AdminFoods.scss';

interface ListState {
  key: string;
  list?: AdminFoodList;
  error?: string;
}

function readParams(search: URLSearchParams): FoodListParams {
  const filter = search.get('filter');
  const page = Number(search.get('page'));
  return {
    q: search.get('q')?.trim() ?? '',
    filter: isFilter(filter) ? filter : 'all',
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

// /admin/food-posts (wireframe A04). Filters, page and the open post live in the URL.
export default function AdminFoodsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = readParams(searchParams);
  const selectedId = Number(searchParams.get('post')) || null;
  const listKey = JSON.stringify(params);

  const [state, setState] = useState<ListState | null>(null);
  const [reloads, setReloads] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState(params.q);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  const requestKey = JSON.stringify([listKey, reloads]);
  const loading = state?.key !== requestKey;
  const list = state?.list;

  useEffect(() => {
    const key = JSON.stringify([listKey, reloads]);
    const controller = new AbortController();
    listAdminFoods(JSON.parse(listKey) as FoodListParams, controller.signal)
      .then((answer) => setState({ key, list: answer }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('Admin food posts: loading the list failed', error);
        const info = getApiError(error, 'Could not load food posts.');
        setState((current) => ({ key, list: current?.list, error: info.message }));
      });
    return () => controller.abort();
  }, [listKey, reloads]);

  /** Changes URL params (null deletes); anything but paging or the open post goes back to page 1. */
  function updateUrl(changes: Record<string, string | null>, options: { keepPage?: boolean; replace?: boolean } = {}) {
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
  }

  function onSearch(value: string) {
    setSearch(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => updateUrl({ q: value.trim() }, { replace: true }), 300);
  }

  const openPost = (id: number | null) => updateUrl({ post: id ? String(id) : null }, { keepPage: true });

  function onChanged(message: string) {
    setNotice(message);
    setReloads((n) => n + 1);
  }

  const counts = list?.counts;
  const open = counts ? counts.AVAILABLE + counts.PARTIALLY_RESERVED + counts.FULLY_RESERVED : 0;

  return (
    <div className="res-page au-page">
      <div className="res-head">
        <div>
          <h1>Food posts</h1>
          <p>
            {counts
              ? `${counts.all.toLocaleString()} posts · ${open.toLocaleString()} live · ${counts.flagged.toLocaleString()} flagged`
              : 'Loading…'}
          </p>
        </div>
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

      <div className="au-toolbar">
        <Input
          className="au-search"
          type="search"
          placeholder="Food, provider or #ID"
          aria-label="Search food posts"
          value={search}
          maxLength={100}
          onChange={(event) => onSearch(event.target.value)}
          prefixIcon={<Icon name="search" size="sm" />}
        />
      </div>

      <div className="res-tabs af-tabs" role="tablist" aria-label="Status">
        {FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            role="tab"
            aria-selected={params.filter === filter.value}
            className={`${params.filter === filter.value ? 'on' : ''}${filter.value === 'flagged' && counts?.flagged ? ' af-tab-flag' : ''}`}
            onClick={() => updateUrl({ filter: filter.value === 'all' ? null : filter.value })}
          >
            {filter.label}
            {counts && <span className="res-tab-count">{counts[filter.value].toLocaleString()}</span>}
          </button>
        ))}
      </div>

      {state?.error && !loading && (
        <Alert variant="danger" className="res-gap">
          <div className="res-alert-row">
            <span>{state.error}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      <div className={`au-split${selectedId ? ' has-panel' : ''}`}>
        <div className="au-list">
          {!list ? (
            !state?.error && <div className="res-skeleton tall" aria-busy="true" />
          ) : list.items.length === 0 ? (
            <div className="res-empty">
              <div className="res-empty-icon">
                <Icon name="box" size="lg" />
              </div>
              <h3>No food posts match</h3>
              <p>{params.q ? `Nothing matches "${params.q}" here.` : 'Nothing is in this list right now.'}</p>
            </div>
          ) : (
            <>
              <section className={`res-card mfp-table-card${loading ? ' au-dim' : ''}`} aria-busy={loading}>
                <div className="mfp-table-wrap">
                  <table className="mfp-table au-table">
                    <thead>
                      <tr>
                        <th>Post</th>
                        <th>Provider</th>
                        <th className="num">Available / total</th>
                        <th>Status</th>
                        <th>Reports</th>
                        <th>Deadline</th>
                        <th>
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.items.map((post) => (
                        <PostRow key={post.food_post_id} post={post} selected={post.food_post_id === selectedId} onOpen={openPost} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {list.total_pages > 1 && (
                <div className="res-pager">
                  <span>
                    {(list.page - 1) * list.limit + 1}–{(list.page - 1) * list.limit + list.items.length} of{' '}
                    {list.total.toLocaleString()}
                  </span>
                  <div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={list.page <= 1}
                      onClick={() => updateUrl({ page: list.page > 2 ? String(list.page - 1) : null }, { keepPage: true })}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={list.page >= list.total_pages}
                      onClick={() => updateUrl({ page: String(list.page + 1) }, { keepPage: true })}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {selectedId && <FoodPostPanel key={selectedId} postId={selectedId} onChanged={onChanged} onClose={() => openPost(null)} />}
      </div>
    </div>
  );
}

function PostRow({ post, selected, onOpen }: { post: AdminFoodRow; selected: boolean; onOpen: (id: number) => void }) {
  const flagged = post.flags.length > 0;
  return (
    <tr className={`${selected ? 'au-sel' : ''}${flagged ? ' af-flagged' : ''}`} onClick={() => onOpen(post.food_post_id)}>
      <td>
        <div className="af-post">
          <VegMark isVeg={post.is_vegetarian} />
          <div>
            <b>
              {post.title} <span className="au-id">#{post.food_post_id}</span>
            </b>
            <small>{[post.category?.name, post.city].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
      </td>
      <td>
        {post.provider.display_name}
        {post.provider.status !== 'ACTIVE' && <small className="au-until">{post.provider.status.toLowerCase()}</small>}
      </td>
      <td className="num">
        {post.quantities.available} / {post.quantities.total}
      </td>
      <td>
        <StatusBadge status={post.status} />
        {post.moderation && <span className={`af-mod ${post.moderation.toLowerCase()}`}>{post.moderation === 'HIDDEN' ? 'Hidden' : 'Removed'}</span>}
      </td>
      <td>
        {post.reports.urgent > 0 ? (
          <span className="af-urgent">{post.reports.urgent} urgent</span>
        ) : post.reports.open > 0 ? (
          <span className="af-reports">{post.reports.open} open</span>
        ) : post.reports.total > 0 ? (
          <span className="au-muted">{post.reports.total} closed</span>
        ) : (
          <span className="au-muted">None</span>
        )}
      </td>
      <td className="af-deadline">{deadline(post.available_until)}</td>
      <td className="right">
        {flagged ? (
          <button
            type="button"
            className="au-flag"
            title={post.flags.map((f) => f.text).join('\n')}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(post.food_post_id);
            }}
          >
            <Icon name="alert" size="sm" />
            Review
          </button>
        ) : (
          <Button
            size="xs"
            variant="ghost"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(post.food_post_id);
            }}
            aria-label={`View ${post.title}`}
          >
            View
          </Button>
        )}
      </td>
    </tr>
  );
}
