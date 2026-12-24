import { apiDelete, apiGet, apiUpload } from '../../../shared/utils/api/client';
import type { HiddenProvider, MyReport, ReportContext, ReportRef, ReportResult } from '../types/reports.types';

export async function getReportContext(ref: ReportRef): Promise<ReportContext> {
  const query = new URLSearchParams();
  if (ref.food) query.set('food', String(ref.food));
  if (ref.reservation) query.set('reservation', String(ref.reservation));
  if (ref.review) query.set('review', String(ref.review));
  return (await apiGet<{ data: ReportContext }>(`/api/reports/context?${query}`)).data;
}

export async function submitReport(
  ref: ReportRef,
  fields: { reason: string; illness: boolean; details: string; hide_provider: boolean },
  images: File[],
): Promise<ReportResult> {
  const body = new FormData();
  if (ref.food) body.append('food_post_id', String(ref.food));
  if (ref.reservation) body.append('reservation_id', String(ref.reservation));
  if (ref.review) body.append('review_id', String(ref.review));
  body.append('reason', fields.reason);
  body.append('illness', String(fields.illness));
  body.append('details', fields.details);
  body.append('hide_provider', String(fields.hide_provider));
  for (const image of images) body.append('images', image);
  return (await apiUpload<{ data: ReportResult }>('/api/reports', body)).data;
}

export async function getMyReports(): Promise<MyReport[]> {
  return (await apiGet<{ data: { items: MyReport[] } }>('/api/reports/mine')).data.items;
}

export async function getHiddenProviders(): Promise<HiddenProvider[]> {
  return (await apiGet<{ data: { items: HiddenProvider[] } }>('/api/me/hidden-providers')).data.items;
}

export async function unhideProvider(providerId: number) {
  await apiDelete(`/api/me/hidden-providers/${providerId}`);
}
