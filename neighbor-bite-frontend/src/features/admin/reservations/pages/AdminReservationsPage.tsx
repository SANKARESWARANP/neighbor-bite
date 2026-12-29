import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Input } from '../../../../shared/common-components/Input/Input';
import { Select } from '../../../../shared/common-components/Select/Select';
import { StatusBadge } from '../../../../shared/common-components/StatusBadge/StatusBadge';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { reservationRef, shortDate } from '../../../reservations/utils/reservationText';
import { downloadReservationsCsv, listAdminReservations } from '../api/adminReservations.api';
import { ReservationPanel } from '../components/ReservationPanel';
import type { AdminReservationList, AdminReservationRow, ReservationListParams } from '../types/adminReservations.types';
import { duration, FILTERS, isFilter, isPeriod, PERIODS } from '../utils/labels';
import '../../../reservations/pages/Reservations.scss';
import '../../../food/pages/MyFoodPosts.scss';
import '../../pages/AdminHomePage.scss';
import '../../users/pages/AdminUsers.scss';
import '../../foods/pages/AdminFoods.scss';
import './AdminReservations.scss';

interface ListState {
  key: string;
  list?: AdminReservationList;
  error?: string;
}

function readParams(search: URLSearchParams): ReservationListParams {
  const filter = search.get('filter');
  const period = search.get('period');
  const page = Number(search.get('page'));
  return {
    q: search.get('q')?.trim() ?? '',
    filter: isFilter(filter) ? filter : 'all',
    period: isPeriod(period) ? period : 'all',
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

// /admin/reservations (wireframe A05). Filters, page and the open reservation live in the URL.
export default function AdminReservationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = readParams(searchParams);
  const selectedId = Number(searchParams.get('reservation')) || null;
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
    listAdminReservations(JSON.parse(listKey) as ReservationListParams, controller.signal)
      .then((answer) => setState({ key, list: answer }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        const info = getApiError(error, 'Could not load reservations.');
        setState((current) => ({ key, list: current?.list, error: info.message }));
      });
    return () => controller.abort();
  }, [listKey, reloads]);

  /** Changes URL params (null deletes); anything but paging or the open reservation goes back to page 1. */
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

  const openReservation = (id: number | null) => updateUrl({ reservation: id ? String(id) : null }, { keepPage: true });

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      await downloadReservationsCsv(params);
    } catch (error) {
      setExportError(getApiError(error, 'Could not export reservations.').message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="res-page au-page">
      <div className="res-head">
        <div>
          <h1>Reservations</h1>
          <p>All reservations across the platform</p>
        </div>
        <div className="res-actions">
          <Button variant="ghost" size="sm" onClick={() => setReloads((n) => n + 1)}>
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={exportCsv}
            isLoading={exporting}
            icon={<Icon name="download" size="sm" />}
            title="Everything that matches the filters. The export is logged."
          >
            Export CSV
          </Button>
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
      {exportError && (
        <Alert variant="danger" className="res-gap">
          {exportError}
        </Alert>
      )}

      {list && <Tiles summary={list.summary} />}

      <div className="au-toolbar">
        <Input
          className="au-search"
          type="search"
          placeholder="RSV ID, user or food"
          aria-label="Search reservations"
          value={search}
          maxLength={100}
          onChange={(event) => onSearch(event.target.value)}
          prefixIcon={<Icon name="search" size="sm" />}
        />
        <Select
          className="au-sort"
          aria-label="Reserved"
          value={params.period}
          onChange={(event) => updateUrl({ period: event.target.value === 'all' ? null : event.target.value })}
          options={PERIODS}
        />
      </div>

      <div className="res-tabs af-tabs" role="tablist" aria-label="Status">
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
                <Icon name="ticket" size="lg" />
              </div>
              <h3>No reservations match</h3>
              <p>{params.q ? `Nothing matches "${params.q}" here.` : 'Nothing is in this list right now.'}</p>
            </div>
          ) : (
            <>
              <section className={`res-card mfp-table-card${loading ? ' au-dim' : ''}`} aria-busy={loading}>
                <div className="mfp-table-wrap">
                  <table className="mfp-table au-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Food</th>
                        <th>Receiver</th>
                        <th>Provider</th>
                        <th className="num">Qty</th>
                        <th>Reserved</th>
                        <th>Status</th>
                        <th>Verification</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.items.map((item) => (
                        <ReservationRow
                          key={item.reservation_id}
                          item={item}
                          selected={item.reservation_id === selectedId}
                          onOpen={openReservation}
                        />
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

        {selectedId && (
          <ReservationPanel
            key={selectedId}
            reservationId={selectedId}
            onChanged={(message) => {
              setNotice(message);
              setReloads((n) => n + 1);
            }}
            onClose={() => openReservation(null)}
          />
        )}
      </div>
    </div>
  );
}

function Tiles({ summary }: { summary: AdminReservationList['summary'] }) {
  const cancelled = summary.cancelled_today;
  const who = [
    cancelled.by_receiver > 0 && `${cancelled.by_receiver} receiver`,
    cancelled.by_provider > 0 && `${cancelled.by_provider} provider`,
    cancelled.by_post > 0 && `${cancelled.by_post} post`,
    cancelled.by_admin > 0 && `${cancelled.by_admin} admin`,
  ].filter(Boolean);

  return (
    <div className="ars-tiles">
      <Tile label="Reserved now" value={summary.active.toLocaleString()} />
      <Tile label="Completed today" value={summary.completed_today.toLocaleString()} />
      <Tile label="Cancelled today" value={cancelled.total.toLocaleString()} sub={who.join(' · ')} />
      <Tile label="Expired today" value={summary.expired_today.toLocaleString()} />
      <Tile
        label="Avg time to pickup"
        value={summary.avg_pickup_minutes === null ? '—' : duration(summary.avg_pickup_minutes)}
        sub="Last 7 days"
      />
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="ao-kpi">
      <div className="ao-kpi-top">{label}</div>
      <div className="ao-kpi-val">{value}</div>
      {sub && <div className="ao-kpi-sub">{sub}</div>}
    </div>
  );
}

interface ReservationRowProps {
  item: AdminReservationRow;
  selected: boolean;
  onOpen: (id: number) => void;
}

function ReservationRow({ item, selected, onOpen }: ReservationRowProps) {
  const code = reservationRef(item.reservation_id);
  return (
    <tr className={selected ? 'au-sel' : ''} onClick={() => onOpen(item.reservation_id)}>
      <td>
        <button
          type="button"
          className="ars-code res-mono"
          onClick={(event) => {
            event.stopPropagation();
            onOpen(item.reservation_id);
          }}
          aria-label={`View ${code}`}
        >
          {code}
        </button>
      </td>
      <td>{item.food.title}</td>
      <td>{item.receiver.display_name}</td>
      <td>{item.provider.display_name}</td>
      <td className="num">{item.quantity}</td>
      <td className="ars-time">{shortDate(item.created_at)}</td>
      <td>
        <StatusBadge status={item.status} />
      </td>
      <td className="ars-time">
        {item.verified_at ? (
          [item.verified_method, shortDate(item.verified_at)].filter(Boolean).join(' · ')
        ) : (
          <span className="au-muted">—</span>
        )}
      </td>
    </tr>
  );
}
