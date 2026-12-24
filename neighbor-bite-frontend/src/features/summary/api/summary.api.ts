import api, { apiGet } from '../../../shared/utils/api/client';
import type { CollectionStats, DonationStats, StatsPeriod } from '../types/summary.types';

function query(period: StatsPeriod) {
  return new URLSearchParams({ period, tz_offset: String(new Date().getTimezoneOffset()) });
}

export async function getDonationStats(period: StatsPeriod): Promise<DonationStats> {
  return (await apiGet<{ data: DonationStats }>(`/api/me/stats/donations?${query(period)}`)).data;
}

export async function getCollectionStats(period: StatsPeriod): Promise<CollectionStats> {
  return (await apiGet<{ data: CollectionStats }>(`/api/me/stats/collections?${query(period)}`)).data;
}

/** Downloads every post in the period as a CSV file. */
export async function downloadDonationsCsv(period: StatsPeriod) {
  const { data } = await api.get<Blob>(`/api/me/stats/donations/export?${query(period)}`, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `neighborbite-donations-${period}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
