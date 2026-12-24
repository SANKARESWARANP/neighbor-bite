import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getApiError } from '../../../shared/utils/api/errors';
import type { StatsPeriod } from '../types/summary.types';
import { isPeriod } from './periods';

/**
 * Loads a summary for the period in the URL (?period=6m|year|all, default 6m).
 * While another period loads, the previous numbers stay on screen (dimmed).
 */
export function useStats<T>(load: (period: StatsPeriod) => Promise<T>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const param = searchParams.get('period');
  const period: StatsPeriod = isPeriod(param) ? param : '6m';

  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; stats?: T; error?: string } | null>(null);
  const key = `${period}:${attempt}`;

  useEffect(() => {
    let cancelled = false;
    const requestKey = `${period}:${attempt}`;
    load(period)
      .then((stats) => {
        if (!cancelled) setLoaded({ key: requestKey, stats });
      })
      .catch((error) => {
        if (!cancelled) {
          setLoaded((current) => ({
            key: requestKey,
            stats: current?.stats,
            error: getApiError(error, 'Could not load your summary.').message,
          }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [period, attempt, load]);

  return {
    period,
    setPeriod: (next: StatsPeriod) => setSearchParams(next === '6m' ? {} : { period: next }),
    stats: loaded?.stats ?? null,
    loading: loaded?.key !== key,
    error: loaded?.key === key ? (loaded.error ?? null) : null,
    retry: () => setAttempt((n) => n + 1),
  };
}
