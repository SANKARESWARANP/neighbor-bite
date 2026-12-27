import { Op } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { AiConversation, AiMessage, FoodPost, sequelize } from "../../../models";
import { generateWithGemini, type GeminiContent } from "./gemini.service";

const MAX_MESSAGE_CHARS = 2000;
const HISTORY_LIMIT = 12;

function makeTitle(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;
}

async function buildLiveFoodContext(): Promise<string> {
  const posts = await FoodPost.findAll({
    where: {
      status: { [Op.in]: ["AVAILABLE", "PARTIALLY_RESERVED"] },
      moderation: null,
      available_until: { [Op.gt]: new Date() },
    },
    attributes: ["title", "is_vegetarian", "available_quantity", "quantity_unit", "available_until"],
    order: [["created_at", "DESC"]],
    limit: 8,
  });

  if (posts.length === 0) {
    return "Currently there are no active food listings on NeighborBite.";
  }

  const lines = posts.map(
    (p) =>
      `- ${p.title} (${p.is_vegetarian ? "Veg" : "Non-veg"}, ${p.available_quantity} ${p.quantity_unit} left, until ${new Date(
        p.available_until,
      ).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })})`,
  );

  return `Currently available food listings on NeighborBite:\n${lines.join("\n")}`;
}

export async function listConversations(userId: number) {
  return AiConversation.findAll({
    where: { user_id: userId },
    attributes: ["ai_conversation_id", "title", "created_at", "updated_at"],
    order: [["updated_at", "DESC"]],
    limit: 30,
  });
}

export async function getConversation(userId: number, conversationId: number) {
  const conversation = await AiConversation.findOne({
    where: { ai_conversation_id: conversationId, user_id: userId },
    attributes: ["ai_conversation_id", "title", "created_at", "updated_at"],
  });

  if (!conversation) {
    throw new AppError(404, "Conversation not found");
  }

  const messages = await AiMessage.findAll({
    where: { conversation_id: conversationId },
    attributes: ["ai_message_id", "role", "content", "created_at"],
    order: [["created_at", "ASC"], ["ai_message_id", "ASC"]],
  });

  return { conversation, messages };
}

export async function deleteConversation(userId: number, conversationId: number) {
  const deleted = await AiConversation.destroy({
    where: { ai_conversation_id: conversationId, user_id: userId },
  });

  if (!deleted) {
    throw new AppError(404, "Conversation not found");
  }

  return { deleted: true };
}

export async function sendChatMessage(
  userId: number,
  input: { conversationId?: number; message: string },
) {
  const text = input.message?.trim();
  if (!text) {
    throw new AppError(400, "message is required");
  }
  if (text.length > MAX_MESSAGE_CHARS) {
    throw new AppError(400, `message must be at most ${MAX_MESSAGE_CHARS} characters`);
  }

  let existingConversation: AiConversation | null = null;
  let history: AiMessage[] = [];

  if (input.conversationId !== undefined) {
    existingConversation = await AiConversation.findOne({
      where: { ai_conversation_id: input.conversationId, user_id: userId },
    });
    if (!existingConversation) {
      throw new AppError(404, "Conversation not found");
    }

    const recent = await AiMessage.findAll({
      where: { conversation_id: existingConversation.ai_conversation_id },
      order: [["created_at", "DESC"], ["ai_message_id", "DESC"]],
      limit: HISTORY_LIMIT,
    });
    history = recent.reverse();
  }

  const liveFoodContext = await buildLiveFoodContext();
  const systemPrompt = [
    "You are NeighborBite Assistant, a helpful, concise assistant for a community food-sharing platform.",
    "You help users with: (1) food safety & storage advice, (2) quick recipe ideas using shared ingredients, (3) finding what's currently available on NeighborBite, and (4) how NeighborBite reservations and QR pickup verification work.",
    "Keep answers practical, friendly, and brief. Never invent food listings that aren't in the live context below.",
    "",
    liveFoodContext,
  ].join("\n");

  const contents: GeminiContent[] = [
    ...history.map((m) => ({
      role: (m.role === "ASSISTANT" ? "model" : "user") as "user" | "model",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text }] },
  ];

  // Call Gemini before writing messages so a quota/API error doesn't leave an unanswered message.
  const aiResult = await generateWithGemini({
    userId,
    feature: "ASSISTANT",
    systemPrompt,
    contents,
    temperature: 0.5,
    maxOutputTokens: 700,
  });

  const saved = await sequelize.transaction(async (transaction) => {
    const conversation =
      existingConversation ??
      (await AiConversation.create(
        { user_id: userId, title: makeTitle(text) },
        { transaction },
      ));

    const userMessage = await AiMessage.create(
      { conversation_id: conversation.ai_conversation_id, role: "USER", content: text },
      { transaction },
    );

    const assistantMessage = await AiMessage.create(
      {
        conversation_id: conversation.ai_conversation_id,
        role: "ASSISTANT",
        content: aiResult.text,
      },
      { transaction },
    );

    if (existingConversation) {
      await conversation.changed("updated_at", true);
      await conversation.save({ transaction });
    }

    return { conversation, userMessage, assistantMessage };
  });

  return {
    conversation: {
      ai_conversation_id: saved.conversation.ai_conversation_id,
      title: saved.conversation.title,
      created_at: saved.conversation.created_at,
      updated_at: saved.conversation.updated_at,
    },
    user_message: saved.userMessage,
    assistant_message: saved.assistantMessage,
    usage: {
      model: aiResult.model,
      input_tokens: aiResult.inputTokens,
      output_tokens: aiResult.outputTokens,
    },
  };
}
