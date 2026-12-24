import api, { apiGet, apiPost, apiUpload } from '../../../shared/utils/api/client';
import type {
  Allergen,
  CreatedFoodPost,
  FeedParams,
  FeedResult,
  FoodDetails,
  FoodPostChanges,
  FoodCategory,
  FoodPostTab,
  ManagedFoodPost,
  MapBounds,
  MapResult,
  MyFoodPostList,
  NewFoodPost,
  PostCancelReason,
  ProviderCancelReason,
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

/**
 * GET /api/foods/map. The feed's filters (sort and paging don't apply). With
 * bounds, the posts in that area; without, the posts within the radius.
 */
export async function getFoodMap(
  params: FeedParams,
  bounds: MapBounds | null,
  signal?: AbortSignal,
): Promise<MapResult> {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.category_ids?.length) query.set('category', params.category_ids.join(','));
  if (params.veg) query.set('veg', params.veg);
  if (params.radius_km) query.set('radius', String(params.radius_km));
  if (params.available_now === false) query.set('available', 'false');
  if (params.exclude_allergen_ids?.length) {
    query.set('exclude_allergens', params.exclude_allergen_ids.join(','));
  }
  if (params.latitude !== undefined && params.longitude !== undefined) {
    query.set('lat', params.latitude.toFixed(5));
    query.set('lng', params.longitude.toFixed(5));
  }
  if (bounds) {
    query.set(
      'bbox',
      [bounds.min_lng, bounds.min_lat, bounds.max_lng, bounds.max_lat].map((n) => n.toFixed(4)).join(','),
    );
  }

  const { data } = await api.get<DataResponse<MapResult>>(`/api/foods/map?${query}`, { signal });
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

/** GET /api/foods/mine: the logged-in user's own posts, one tab at a time. */
export async function getMyFoodPosts(tab: FoodPostTab, page = 1): Promise<MyFoodPostList> {
  const query = new URLSearchParams({ tab, limit: '10' });
  if (page > 1) query.set('page', String(page));
  return (await apiGet<DataResponse<MyFoodPostList>>(`/api/foods/mine?${query}`)).data;
}

/** GET /api/foods/:id/manage: one of your own posts, with every reservation on it. */
export async function getManagedFoodPost(id: number): Promise<ManagedFoodPost> {
  return (await apiGet<DataResponse<ManagedFoodPost>>(`/api/foods/${id}/manage`)).data;
}

/** The provider cancels one reservation on their post. The quantity goes back to available. */
export async function cancelReservationAsProvider(
  reservationId: number,
  reason: ProviderCancelReason,
  message: string | null,
): Promise<void> {
  await apiPost(`/api/reservations/${reservationId}/cancel`, message ? { reason, message } : { reason });
}

/** POST /api/foods/:id/cancel: closes the post and cancels every active reservation on it. */
export async function cancelFoodPost(
  id: number,
  reason: PostCancelReason,
  message: string | null,
): Promise<{ cancelled_reservations: number; released_quantity: number }> {
  const body = message ? { reason, message } : { reason };
  return (
    await apiPost<DataResponse<{ cancelled_reservations: number; released_quantity: number }>>(
      `/api/foods/${id}/cancel`,
      body,
    )
  ).data;
}

/**
 * PATCH /api/foods/:id. Send only what changed. To change the photos, pass the
 * full new order, cover first: "e<id>" keeps a photo the post has, "u<n>" is
 * the n-th file in `files`.
 */
export async function updateFoodPost(
  id: number,
  changes: FoodPostChanges,
  photos?: { order: string[]; files: File[] },
): Promise<{ changed: string[]; notified: number }> {
  const body = new FormData();
  for (const [field, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (field === 'allergen_ids') {
      const ids = value as number[];
      // Sent empty for "no allergens".
      if (ids.length === 0) body.append('allergen_ids', '');
      for (const allergenId of ids) body.append('allergen_ids', String(allergenId));
    } else {
      body.append(field, value === null ? '' : String(value));
    }
  }
  if (photos) {
    body.append('photo_order', photos.order.join(','));
    for (const file of photos.files) body.append('images', file);
  }
  const { data } = await api.patch<DataResponse<{ changed: string[]; notified: number }>>(`/api/foods/${id}`, body, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
}
