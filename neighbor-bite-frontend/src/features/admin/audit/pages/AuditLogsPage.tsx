import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert } from '../../../../shared/common-components/Alert/Alert';
import { Avatar } from '../../../../shared/common-components/Avatar/Avatar';
import { Button } from '../../../../shared/common-components/Button/Button';
import { Input } from '../../../../shared/common-components/Input/Input';
import { Select } from '../../../../shared/common-components/Select/Select';
import { Icon } from '../../../../shared/icons/Icon';
import { getApiError } from '../../../../shared/utils/api/errors';
import { downloadAuditCsv, listAuditLogs, type AuditFilters, type AuditLogItem } from '../api/auditLogs.api';
import { aboutEntity, actionLook, ACTORS, AREAS, DEFAULT_PERIOD, noActorName, PERIODS } from '../utils/labels';
import '../../../reservations/pages/Reservations.scss';
import '../../../food/pages/MyFoodPosts.scss';
import './AuditLogs.scss';

const pick = (options: { value: string }[], value: string | null, fallback: string) =>
  options.some((option) => option.value === value) ? value! : fallback;

interface LoadState {
  key: string;
  items: AuditLogItem[];
  hasMore: boolean;
  error?: string;
}

// /admin/audit-logs (wireframe A10). The filters live in the URL.
export default function AuditLogsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q')?.trim() ?? '';
  const area = pick(AREAS, searchParams.get('area'), '');
  const actor = pick(ACTORS, searchParams.get('actor'), '');
  const period = pick(PERIODS, searchParams.get('period'), DEFAULT_PERIOD);
  const filterKey = JSON.stringify({
    q: q || undefined,
    area: area || undefined,
    actor: actor || undefined,
    days: period === 'all' ? undefined : period,
  } satisfies AuditFilters);

  const [reloads, setReloads] = useState(0);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [search, setSearch] = useState(q);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  const key = `${reloads}:${filterKey}`;
  const loading = loaded?.key !== key;

  useEffect(() => {
    const controller = new AbortController();
    const requestKey = `${reloads}:${filterKey}`;
    listAuditLogs(JSON.parse(filterKey) as AuditFilters, undefined, controller.signal)
      .then((list) => setLoaded({ key: requestKey, items: list.items, hasMore: list.has_more }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        const { message } = getApiError(error, 'Could not load the audit log.');
        setLoaded({ key: requestKey, items: [], hasMore: false, error: message });
      });
    return () => controller.abort();
  }, [filterKey, reloads]);

  function setFilter(name: string, value: string, replace = false) {
    setActionError(null);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace },
    );
  }

  function onSearch(value: string) {
    setSearch(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setFilter('q', value.trim(), true), 300);
  }

  async function loadMore() {
    if (!loaded || loading) return;
    setLoadingMore(true);
    setActionError(null);
    try {
      const list = await listAuditLogs(JSON.parse(filterKey) as AuditFilters, loaded.items.at(-1)?.audit_log_id);
      // Ignored if the filters changed meanwhile.
      setLoaded((prev) =>
        prev?.key === key ? { ...prev, items: [...prev.items, ...list.items], hasMore: list.has_more } : prev,
      );
    } catch (error) {
      setActionError(getApiError(error, 'Could not load more entries.').message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function exportCsv() {
    setExporting(true);
    setActionError(null);
    try {
      await downloadAuditCsv(JSON.parse(filterKey) as AuditFilters);
    } catch (error) {
      setActionError(getApiError(error, 'Could not export the audit log.').message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="res-page al-page">
      <div className="res-head">
        <div>
          <h1>Audit logs</h1>
          <p>Who did what, and when. Read-only.</p>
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
            title="Everything that matches, with full IP addresses. The export is logged."
          >
            Export CSV
          </Button>
        </div>
      </div>

      <div className="al-toolbar">
        <Input
          className="al-search"
          type="search"
          placeholder="Name, email or code (RSV-12, FD-3)"
          aria-label="Search the audit log"
          value={search}
          maxLength={100}
          onChange={(event) => onSearch(event.target.value)}
          prefixIcon={<Icon name="search" size="sm" />}
        />
        <Select aria-label="Area" value={area} options={AREAS} onChange={(event) => setFilter('area', event.target.value)} />
        <Select aria-label="Who" value={actor} options={ACTORS} onChange={(event) => setFilter('actor', event.target.value)} />
        <Select
          aria-label="Period"
          value={period}
          options={PERIODS}
          onChange={(event) => setFilter('period', event.target.value === DEFAULT_PERIOD ? '' : event.target.value)}
        />
      </div>

      {actionError && (
        <Alert variant="danger" className="res-gap">
          {actionError}
        </Alert>
      )}

      {!loaded ? (
        <div className="res-skeleton tall" aria-busy="true" />
      ) : loaded.error && !loading ? (
        <Alert variant="danger">
          <div className="res-alert-row">
            <span>{loaded.error}</span>
            <Button size="sm" variant="outline" onClick={() => setReloads((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : loaded.items.length === 0 && !loading ? (
        <div className="res-empty">
          <div className="res-empty-icon">
            <Icon name="file" size="lg" />
          </div>
          <h3>Nothing recorded</h3>
          <p>No entries match these filters. Try a longer period.</p>
        </div>
      ) : (
        <>
          <section className={`res-card mfp-table-card${loading ? ' al-dim' : ''}`} aria-busy={loading}>
            <div className="mfp-table-wrap">
              <table className="mfp-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Who</th>
                    <th>Action</th>
                    <th>About</th>
                    <th>IP</th>
                    <th>
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loaded.items.map((item) => (
                    <LogRow
                      key={item.audit_log_id}
                      item={item}
                      open={item.audit_log_id === openId}
                      onToggle={() => setOpenId((id) => (id === item.audit_log_id ? null : item.audit_log_id))}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          {loaded.hasMore && !loading && (
            <div className="al-more">
              <Button variant="outline" size="sm" onClick={loadMore} isLoading={loadingMore}>
                Load more
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LogRow({ item, open, onToggle }: { item: AuditLogItem; open: boolean; onToggle: () => void }) {
  const at = new Date(item.at);
  const look = actionLook(item.action);
  const about = aboutEntity(item);
  const detailsId = `log-${item.audit_log_id}`;

  return (
    <Fragment>
      <tr className={open ? 'al-open' : ''}>
        <td className="al-time">
          {at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
          <small>{at.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</small>
        </td>
        <td>
          {item.actor ? (
            <span className="al-who">
              <Avatar name={item.actor.display_name} src={item.actor.avatar_url} size="sm" />
              <span>
                {item.actor.display_name}
                <small>
                  USR-{item.actor.user_id}
                  {item.actor.role === 'ADMIN' && ' · Admin'}
                </small>
              </span>
            </span>
          ) : (
            <span className="al-muted">{noActorName(item.action)}</span>
          )}
        </td>
        <td>
          <span className={`al-action ${look.tone}`} title={item.action}>
            {look.label}
          </span>
        </td>
        <td>
          {about ? (
            <span className="al-about">
              {about.link ? (
                <Link to={about.link} className="res-link">
                  {about.code}
                </Link>
              ) : (
                about.code
              )}
              {about.name && <small>{about.name}</small>}
            </span>
          ) : (
            <span className="al-muted">—</span>
          )}
        </td>
        <td className="al-muted res-mono">{item.ip ?? '—'}</td>
        <td className="right">
          {item.details && (
            <Button size="xs" variant="ghost" aria-expanded={open} aria-controls={detailsId} onClick={onToggle}>
              {open ? 'Hide' : 'Details'}
            </Button>
          )}
        </td>
      </tr>
      {open && item.details && (
        <tr id={detailsId} className="al-details">
          <td colSpan={6}>
            <pre>{JSON.stringify(item.details, null, 2)}</pre>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
