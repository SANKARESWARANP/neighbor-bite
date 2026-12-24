import { apiGet } from '../../../shared/utils/api/client';
import type { DashboardSummary } from '../types/dashboard.types';

/** GET /api/dashboard/summary. The device position, if known, is used for "food nearby". */
export async function getDashboardSummary(
  coords?: { latitude: number; longitude: number } | null,
): Promise<DashboardSummary> {
  const query = new URLSearchParams({ tz_offset: String(new Date().getTimezoneOffset()) });
  if (coords) {
    query.set('lat', coords.latitude.toFixed(5));
    query.set('lng', coords.longitude.toFixed(5));
  }
  return (await apiGet<{ data: DashboardSummary }>(`/api/dashboard/summary?${query}`)).data;
}
