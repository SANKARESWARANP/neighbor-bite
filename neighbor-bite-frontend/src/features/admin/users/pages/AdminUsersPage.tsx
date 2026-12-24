import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Input } from '../../../../shared/common-components/Input/Input';
import { Select } from '../../../../shared/common-components/Select/Select';
import { StatusBadge } from '../../../../shared/common-components/StatusBadge/StatusBadge';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { downloadUsersCsv, listAdminUsers } from '../api/adminUsers.api';
import { UserPanel } from '../components/UserPanel';
import type { AdminUserList, AdminUserRow, UserListParams } from '../types/adminUsers.types';
import { FILTERS, isFilter, isSort, shortDate, SORTS } from '../utils/labels';
import '../../../reservations/pages/Reservations.scss';
import '../../../food/pages/MyFoodPosts.scss';
import './AdminUsers.scss';

interface ListState {
  key: string;
  list?: AdminUserList;
  error?: string;
}

function readParams(search: URLSearchParams): UserListParams {
  const filter = search.get('filter');
  const sort = search.get('sort');
  const page = Number(search.get('page'));
  return {
    q: search.get('q')?.trim() ?? '',
    filter: isFilter(filter) ? filter : 'all',
    sort: isSort(sort) ? sort : 'newest',
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

// /admin/users (wireframe A02). Filters, page and the open user live in the URL.
export default function AdminUsersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = readParams(searchParams);
  const selectedId = Number(searchParams.get('user')) || null;
  // The list doesn't depend on which user is open.
  const listKey = JSON.stringify(params);

  const [state, setState] = useState<ListState | null>(null);
  const [reloads, setReloads] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [search, setSearch] = useState(params.q);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  const requestKey = JSON.stringify([listKey, reloads]);
  const loading = state?.key !== requestKey;
  const list = state?.list;

  useEffect(() => {
    const key = JSON.stringify([listKey, reloads]);
    const controller = new AbortController();
    listAdminUsers(JSON.parse(listKey) as UserListParams, controller.signal)
      .then((answer) => setState({ key, list: answer }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('Admin users: loading the list failed', error);
        const info = getApiError(error, 'Could not load users.');
        setState((current) => ({ key, list: current?.list, error: info.message }));
      });
    return () => controller.abort();
  }, [listKey, reloads]);

  /** Changes URL params (null deletes); anything but paging or the open user goes back to page 1. */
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

  function onSearch(value: string) {
    setSearch(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => updateUrl({ q: value.trim() }, { replace: true }), 300);
  }

  const openUser = (id: number | null) => updateUrl({ user: id ? String(id) : null }, { keepPage: true });

  function onChanged(message: string) {
    setNotice(message);
    setReloads((n) => n + 1);
  }
  const closePanel = () => updateUrl({ user: null }, { keepPage: true });

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      await downloadUsersCsv(params);
    } catch (error) {
      setExportError(getApiError(error, 'Could not export users.').message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="res-page au-page">
      <div className="res-head">
        <div>
          <h1>Users</h1>
          <p>
            {list
              ? `${list.counts.all.toLocaleString()} registered · ${list.counts.suspended.toLocaleString()} suspended`
              : 'Loading…'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={exportCsv} isLoading={exporting} icon={<Icon name="download" size="sm" />}>
          Export CSV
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
      {exportError && (
        <Alert variant="danger" className="res-gap">
          {exportError}
        </Alert>
      )}

      <div className="au-toolbar">
        <Input
          className="au-search"
          type="search"
          placeholder="Name, email, mobile or #ID"
          aria-label="Search users"
          value={search}
          maxLength={100}
          onChange={(event) => onSearch(event.target.value)}
          prefixIcon={<Icon name="search" size="sm" />}
        />
        <Select
          className="au-sort"
          aria-label="Sort"
          value={params.sort}
          onChange={(event) => updateUrl({ sort: event.target.value === 'newest' ? null : event.target.value })}
          options={SORTS}
        />
      </div>

      <div className="res-tabs" role="tablist" aria-label="Status">
        {FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            role="tab"
            aria-selected={params.filter === filter.value}
            className={params.filter === filter.value ? 'on' : ''}
            onClick={() => updateUrl({ filter: filter.value === 'all' ? null : filter.value })}
          >
            {filter.label}
            {list && <span className="res-tab-count">{list.counts[filter.value].toLocaleString()}</span>}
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
                <Icon name="user" size="lg" />
              </div>
              <h3>No users match</h3>
              <p>{params.q ? `Nothing matches "${params.q}" here.` : 'Nobody is in this list right now.'}</p>
            </div>
          ) : (
            <>
              <section className={`res-card mfp-table-card${loading ? ' au-dim' : ''}`} aria-busy={loading}>
                <div className="mfp-table-wrap">
                  <table className="mfp-table au-table">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Joined</th>
                        <th className="num">Posts</th>
                        <th className="num">Pickups</th>
                        <th className="num">No-shows</th>
                        <th className="num">Reports</th>
                        <th>Status</th>
                        <th>
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.items.map((user) => (
                        <UserRow key={user.user_id} user={user} selected={user.user_id === selectedId} onOpen={openUser} />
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

        {selectedId && <UserPanel key={selectedId} userId={selectedId} onChanged={onChanged} onClose={closePanel} />}
      </div>
    </div>
  );
}

function UserRow({ user, selected, onOpen }: { user: AdminUserRow; selected: boolean; onOpen: (id: number) => void }) {
  return (
    <tr className={selected ? 'au-sel' : ''} onClick={() => onOpen(user.user_id)}>
      <td>
        <div className="au-user">
          <Avatar name={user.display_name} src={user.avatar_url} size="sm" />
          <div>
            <b>
              {user.display_name} <span className="au-id">#{user.user_id}</span>
              {user.role === 'ADMIN' && <span className="au-role">Admin</span>}
            </b>
            <small>{user.email}</small>
          </div>
        </div>
      </td>
      <td>{shortDate(user.created_at)}</td>
      <td className="num">{user.posts}</td>
      <td className="num">{user.pickups}</td>
      <td className={`num${user.flags.some((f) => f.code === 'NO_SHOWS') ? ' au-bad' : ''}`}>{user.no_shows}</td>
      <td className={`num${user.flags.some((f) => f.code === 'REPORTED') ? ' au-bad' : ''}`}>{user.reports}</td>
      <td>
        <StatusBadge status={user.status === 'ACTIVE' ? 'ACTIVE_USER' : user.status} />
        {user.status === 'SUSPENDED' && (
          <small className="au-until">{user.suspended_until ? `until ${shortDate(user.suspended_until)}` : 'permanent'}</small>
        )}
      </td>
      <td className="right">
        {user.flags.length > 0 ? (
          <button
            type="button"
            className="au-flag"
            title={user.flags.map((f) => f.text).join('\n')}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(user.user_id);
            }}
          >
            <Icon name="alert" size="sm" />
            Flagged
          </button>
        ) : (
          <Button
            size="xs"
            variant="ghost"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(user.user_id);
            }}
            aria-label={`View ${user.display_name}`}
          >
            View
          </Button>
        )}
      </td>
    </tr>
  );
}
