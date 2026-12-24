import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Select } from '../../../../shared/common-components/Select/Select';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { listAdminReports } from '../api/adminReports.api';
import { ReportDetail } from '../components/ReportDetail';
import type { AdminReportList, ReportListParams } from '../types/adminReports.types';
import { age, duration, isPriority, isTab, PRIORITY_LABELS, RESOLUTION_LABELS, TABS } from '../utils/labels';
import '../../../reservations/pages/Reservations.scss';
import '../../users/pages/AdminUsers.scss';
import '../../foods/pages/AdminFoods.scss';
import './AdminReports.scss';

interface ListState {
  key: string;
  list?: AdminReportList;
  error?: string;
}

function readParams(search: URLSearchParams): ReportListParams {
  const tab = search.get('tab');
  const priority = search.get('priority');
  const page = Number(search.get('page'));
  const post = Number(search.get('post'));
  return {
    tab: isTab(tab) ? tab : 'open',
    priority: isPriority(priority) ? priority : null,
    post: Number.isInteger(post) && post > 0 ? post : null,
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

// /admin/reports (wireframe A06). Urgent first, then oldest. Filters and the open report live in the URL.
export default function AdminReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = readParams(searchParams);
  const selectedId = Number(searchParams.get('report')) || null;
  const listKey = JSON.stringify(params);

  const [state, setState] = useState<ListState | null>(null);
  const [reloads, setReloads] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const requestKey = JSON.stringify([listKey, reloads]);
  const loading = state?.key !== requestKey;
  const list = state?.list;

  useEffect(() => {
    const key = JSON.stringify([listKey, reloads]);
    const controller = new AbortController();
    listAdminReports(JSON.parse(listKey) as ReportListParams, controller.signal)
      .then((answer) => setState({ key, list: answer }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('Admin reports: loading the queue failed', error);
        setState((current) => ({ key, list: current?.list, error: getApiError(error, 'Could not load reports.').message }));
      });
    return () => controller.abort();
  }, [listKey, reloads]);

  function updateUrl(changes: Record<string, string | null>, keepPage = false) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      if (!keepPage) next.delete('page');
      return next;
    });
  }

  function onChanged(message: string) {
    setNotice(message);
    setReloads((n) => n + 1);
  }

  const counts = list?.counts;

  return (
    <div className="res-page au-page ar-page">
      <div className="res-head">
        <div>
          <h1>Reports</h1>
          <p>
            {counts
              ? [
                  `${counts.open} open`,
                  `${counts.urgent} urgent`,
                  list.average_resolution_minutes !== null && `average resolution time ${duration(list.average_resolution_minutes)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Loading…'}
          </p>
        </div>
        <Select
          className="ar-priority"
          aria-label="Priority"
          value={params.priority ?? ''}
          onChange={(event) => updateUrl({ priority: event.target.value || null })}
          options={[
            { value: '', label: 'All priorities' },
            { value: 'URGENT', label: 'Urgent' },
            { value: 'HIGH', label: 'High' },
            { value: 'NORMAL', label: 'Normal' },
          ]}
        />
      </div>

      {params.post && (
        <Alert variant="info" className="res-gap">
          <div className="res-alert-row">
            <span>Showing reports about food post #{params.post}.</span>
            <button type="button" className="res-link" onClick={() => updateUrl({ post: null })}>
              Show all reports
            </button>
          </div>
        </Alert>
      )}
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

      <div className={`ar-split${selectedId ? ' has-detail' : ''}`}>
        <section className={`res-card ar-queue${loading ? ' au-dim' : ''}`} aria-busy={loading}>
          <div className="res-tabs ar-tabs" role="tablist" aria-label="Status">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={params.tab === t.value}
                className={params.tab === t.value ? 'on' : ''}
                onClick={() => updateUrl({ tab: t.value === 'open' ? null : t.value })}
              >
                {t.label}
                {counts && t.value !== 'resolved' && <span className="res-tab-count">{counts[t.value]}</span>}
              </button>
            ))}
          </div>

          {!list ? (
            !state?.error && <div className="res-skeleton tall" aria-busy="true" />
          ) : list.items.length === 0 ? (
            <div className="res-empty ar-empty">
              <div className="res-empty-icon">
                <Icon name="flag" size="lg" />
              </div>
              <h3>{params.tab === 'resolved' ? 'Nothing closed yet' : 'Queue is clear'}</h3>
              <p>{params.tab === 'resolved' ? 'Closed reports show here.' : 'No reports are waiting here.'}</p>
            </div>
          ) : (
            <ul className="ar-list">
              {list.items.map((item) => (
                <li key={item.report_id}>
                  <button
                    type="button"
                    className={`ar-item${item.report_id === selectedId ? ' on' : ''}`}
                    onClick={() => updateUrl({ report: String(item.report_id) }, true)}
                    aria-current={item.report_id === selectedId ? 'true' : undefined}
                  >
                    <span className="ar-item-top">
                      <span className={`ar-prio ${item.priority.toLowerCase()}`}>{PRIORITY_LABELS[item.priority]}</span>
                      <small>{params.tab === 'resolved' && item.resolved_at ? age(item.resolved_at) : age(item.created_at)}</small>
                    </span>
                    <b>
                      {item.reason_label}
                      {item.illness && ' · illness'}
                    </b>
                    <span className="ar-item-sub">
                      {item.subject} · by {item.reporter?.display_name ?? 'deleted user'}
                    </span>
                    {params.tab === 'resolved' ? (
                      <span className="ar-item-sub">{RESOLUTION_LABELS[item.resolution ?? ''] ?? item.status}</span>
                    ) : (
                      (item.assigned_admin || item.auto_hidden) && (
                        <span className="ar-item-sub">
                          {[item.assigned_admin && `With ${item.assigned_admin.display_name}`, item.auto_hidden && 'Listing auto-hidden'].filter(Boolean).join(' · ')}
                        </span>
                      )
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {list && list.total_pages > 1 && (
            <div className="res-pager ar-pager">
              <span>
                Page {list.page} of {list.total_pages}
              </span>
              <div>
                <Button size="sm" variant="outline" disabled={list.page <= 1} onClick={() => updateUrl({ page: list.page > 2 ? String(list.page - 1) : null }, true)}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={list.page >= list.total_pages} onClick={() => updateUrl({ page: String(list.page + 1) }, true)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </section>

        {selectedId ? (
          <ReportDetail key={selectedId} reportId={selectedId} onChanged={onChanged} onClose={() => updateUrl({ report: null }, true)} />
        ) : (
          <section className="res-card ar-placeholder">
            <Icon name="flag" size="lg" />
            <p>Choose a report to review it.</p>
          </section>
        )}
      </div>
    </div>
  );
}
