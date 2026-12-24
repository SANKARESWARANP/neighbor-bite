import { apiDelete, apiGet, apiPatch, apiPost } from '../../../../shared/utils/api/client';
import type { AdminCategory, CategoryInput } from '../types/adminCategories.types';

export async function listAdminCategories(): Promise<AdminCategory[]> {
  return (await apiGet<{ data: AdminCategory[] }>('/api/admin/categories')).data;
}

export async function createCategory(input: CategoryInput): Promise<AdminCategory> {
  return (await apiPost<{ data: AdminCategory }>('/api/admin/categories', input)).data;
}

/** Only the fields sent change. */
export async function updateCategory(id: number, input: Partial<CategoryInput>): Promise<AdminCategory> {
  return (await apiPatch<{ data: AdminCategory }>(`/api/admin/categories/${id}`, input)).data;
}

export async function deleteCategory(id: number): Promise<void> {
  await apiDelete(`/api/admin/categories/${id}`);
}

/** Every category id, in the new order. Returns the reordered list. */
export async function reorderCategories(ids: number[]): Promise<AdminCategory[]> {
  return (await apiPatch<{ data: AdminCategory[] }>('/api/admin/categories/order', { ids })).data;
}
