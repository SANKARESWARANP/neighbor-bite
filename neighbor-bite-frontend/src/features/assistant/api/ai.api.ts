import api from '../../../shared/utils/api/client';

export interface AiQuota {
  configured: boolean;
  provider: string;
  model: string;
  used_today: number;
  daily_limit: number;
  remaining_today: number;
}

export interface AiConversationItem {
  ai_conversation_id: number;
  title: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiMessageItem {
  ai_message_id: number;
  role: 'USER' | 'ASSISTANT';
  content: string;
  created_at: string;
}

export interface ChatResponse {
  conversation: AiConversationItem;
  user_message: AiMessageItem;
  assistant_message: AiMessageItem;
  usage: {
    model: string;
    input_tokens: number;
    output_tokens: number;
  };
}

export async function getAiUsage(signal?: AbortSignal): Promise<AiQuota> {
  const { data } = await api.get<AiQuota>('/api/ai/usage', { signal });
  return data;
}

export async function listAiConversations(signal?: AbortSignal): Promise<AiConversationItem[]> {
  const { data } = await api.get<{ items: AiConversationItem[] }>('/api/ai/conversations', { signal });
  return data.items;
}

export async function getAiConversation(
  id: number,
  signal?: AbortSignal,
): Promise<{ conversation: AiConversationItem; messages: AiMessageItem[] }> {
  const { data } = await api.get<{ conversation: AiConversationItem; messages: AiMessageItem[] }>(
    `/api/ai/conversations/${id}`,
    { signal },
  );
  return data;
}

export async function deleteAiConversation(id: number): Promise<void> {
  await api.delete(`/api/ai/conversations/${id}`);
}

export async function sendAiChat(body: { conversation_id?: number; message: string }): Promise<ChatResponse> {
  const { data } = await api.post<ChatResponse>('/api/ai/chat', body);
  return data;
}

export interface FoodHelperSuggestion {
  title: string;
  description: string;
  ingredients: string;
  is_vegetarian: boolean;
  category_id: number | null;
  allergen_ids: number[];
}

export async function suggestFoodWithAi(body: {
  title?: string;
  image_base64?: string;
  mime_type?: string;
}): Promise<FoodHelperSuggestion> {
  const { data } = await api.post<FoodHelperSuggestion>('/api/ai/food-helper', body);
  return data;
}

export interface RecommendedPick {
  food_post_id: number;
  title: string;
  is_vegetarian: boolean;
  available_quantity: number;
  quantity_unit: string;
  available_until: string;
  reason: string;
}

export interface RecommendationsResponse {
  summary: string;
  picks: RecommendedPick[];
}

export async function getAiRecommendations(vegOnly?: boolean): Promise<RecommendationsResponse> {
  const query = vegOnly ? '?veg_only=true' : '';
  const { data } = await api.get<RecommendationsResponse>(`/api/ai/recommendations${query}`);
  return data;
}
