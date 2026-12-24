import api, { apiGet, apiPost } from '../../../../shared/utils/api/client';
import type { AdminFoodDetail, AdminFoodList, FoodListParams, RemoveReason, RemoveResult } from '../types/adminFoods.types';

export async function listAdminFoods(params: FoodListParams, signal?: AbortSignal): Promise<AdminFoodList> {
  const query = new URLSearchParams({ filter: params.filter });
  if (params.q) query.set('q', params.q);
  if (params.page > 1) query.set('page', String(params.page));
  const { data } = await api.get<{ data: AdminFoodList }>(`/api/admin/foods?${query}`, { signal });
  return data.data;
}

export async function getAdminFood(id: number): Promise<AdminFoodDetail> {
  return (await apiGet<{ data: AdminFoodDetail }>(`/api/admin/foods/${id}`)).data;
}

/** Soft and reversible: out of Find food and the map, can't be reserved. */
export async function hideAdminFood(id: number, reason: string) {
  await apiPost(`/api/admin/foods/${id}/hide`, { reason });
}

export async function unhideAdminFood(id: number) {
  await apiPost(`/api/admin/foods/${id}/unhide`, {});
}

/** Emergency removal: cancels the post and its reservations; can't be undone. */
export async function removeAdminFood(
  id: number,
  body: { reason: RemoveReason; alert_collected: boolean; suspend_provider: boolean; note: string | null },
): Promise<RemoveResult> {
  return (await apiPost<{ data: RemoveResult }>(`/api/admin/foods/${id}/remove`, body)).data;
}
