import api, { apiGet, apiUpload } from '../../../shared/utils/api/client';
import type {
  Allergen,
  CreatedFoodPost,
  FeedParams,
  FeedResult,
  FoodDetails,
  FoodCategory,
  NewFoodPost,
  ReserveResult,
} from '../types/food.types';

interface DataResponse<T> {
  message?: string;
  data: T;
}

export async function getCategories(): Promise<FoodCategory[]> {
  return (await apiGet<DataResponse<FoodCategory[]>>('/api/categories')).data;
}

export async function getAllergens(): Promise<Allergen[]> {
  return (await apiGet<DataResponse<Allergen[]>>('/api/allergens')).data;
}

export async function createFoodPost(post: NewFoodPost, photos: File[]): Promise<CreatedFoodPost> {
  const body = new FormData();
  body.append('title', post.title);
  if (post.description) body.append('description', post.description);
  if (post.ingredients) body.append('ingredients', post.ingredients);
  body.append('category_id', String(post.category_id));
  body.append('pickup_address_id', String(post.pickup_address_id));
  body.append('is_vegetarian', String(post.is_vegetarian));
  body.append('total_quantity', String(post.total_quantity));
  body.append('quantity_unit', post.quantity_unit);
  if (post.prepared_at) body.append('prepared_at', post.prepared_at);
  body.append('available_until', post.available_until);
  for (const id of post.allergen_ids) body.append('allergen_ids', String(id));
  for (const photo of photos) body.append('images', photo);

  return (await apiUpload<DataResponse<CreatedFoodPost>>('/api/foods', body)).data;
}

/** GET /api/foods. Only the values that are set are sent. */
export async function listFoods(params: FeedParams, signal?: AbortSignal): Promise<FeedResult> {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.category_ids?.length) query.set('category', params.category_ids.join(','));
  if (params.veg) query.set('veg', params.veg);
  if (params.radius_km) query.set('radius', String(params.radius_km));
  if (params.available_now === false) query.set('available', 'false');
  if (params.exclude_allergen_ids?.length) {
    query.set('exclude_allergens', params.exclude_allergen_ids.join(','));
  }
  if (params.sort) query.set('sort', params.sort);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  if (params.latitude !== undefined && params.longitude !== undefined) {
    query.set('lat', params.latitude.toFixed(5));
    query.set('lng', params.longitude.toFixed(5));
  }

  const { data } = await api.get<DataResponse<FeedResult>>(`/api/foods?${query}`, { signal });
  return data.data;
}

/** GET /api/foods/:id. The device position (if any) is used for the distance. */
export async function getFoodDetails(
  id: number,
  coords?: { latitude: number; longitude: number } | null,
): Promise<FoodDetails> {
  const query = coords ? `?lat=${coords.latitude.toFixed(5)}&lng=${coords.longitude.toFixed(5)}` : '';
  return (await apiGet<DataResponse<FoodDetails>>(`/api/foods/${id}${query}`)).data;
}

/**
 * POST /api/foods/:id/reservations. Send the same key when retrying the same
 * request, so a double click or a retry never reserves twice.
 */
export async function reserveFood(id: number, quantity: number, idempotencyKey: string): Promise<ReserveResult> {
  const { data } = await api.post<DataResponse<ReserveResult>>(
    `/api/foods/${id}/reservations`,
    { quantity },
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
  return data.data;
}
