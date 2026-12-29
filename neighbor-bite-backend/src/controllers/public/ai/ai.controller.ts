import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import {
  deleteConversation,
  getConversation,
  listConversations,
  sendChatMessage,
} from "../../../services/public/ai/assistant.service";
import { suggestFoodDetails } from "../../../services/public/ai/food_helper.service";
import { getUserAiQuota } from "../../../services/public/ai/gemini.service";
import { getFoodRecommendations } from "../../../services/public/ai/recommendations.service";

function parseId(raw: unknown) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError(400, "Invalid conversation id");
  }
  return id;
}

export async function getAiQuota(req: AuthenticatedRequest, res: Response) {
  const quota = await getUserAiQuota(req.user!.id);
  return res.json(quota);
}

export async function getConversations(req: AuthenticatedRequest, res: Response) {
  const conversations = await listConversations(req.user!.id);
  return res.json({ items: conversations });
}

export async function getConversationById(req: AuthenticatedRequest, res: Response) {
  const data = await getConversation(req.user!.id, parseId(req.params.id));
  return res.json(data);
}

export async function removeConversation(req: AuthenticatedRequest, res: Response) {
  const result = await deleteConversation(req.user!.id, parseId(req.params.id));
  return res.json(result);
}

export async function postChatMessage(req: AuthenticatedRequest, res: Response) {
  const { conversation_id, message } = (req.body ?? {}) as {
    conversation_id?: unknown;
    message?: unknown;
  };

  if (typeof message !== "string") {
    throw new AppError(400, "message must be a string");
  }

  let conversationId: number | undefined;
  if (conversation_id !== undefined && conversation_id !== null) {
    conversationId = parseId(conversation_id);
  }

  const result = await sendChatMessage(req.user!.id, { conversationId, message });
  return res.json(result);
}

export async function postFoodHelper(req: AuthenticatedRequest, res: Response) {
  const { title, image_base64, mime_type } = (req.body ?? {}) as {
    title?: unknown;
    image_base64?: unknown;
    mime_type?: unknown;
  };

  const result = await suggestFoodDetails(req.user!.id, {
    title: typeof title === "string" ? title : undefined,
    imageBase64: typeof image_base64 === "string" ? image_base64 : undefined,
    mimeType: typeof mime_type === "string" ? mime_type : undefined,
  });

  return res.json(result);
}

export async function getRecommendations(req: AuthenticatedRequest, res: Response) {
  const vegOnly = req.query.veg_only === "true";
  const result = await getFoodRecommendations(req.user!.id, { vegOnly });
  return res.json(result);
}
