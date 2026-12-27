import { Op } from "sequelize";
import { env } from "../../../config/env";
import { AppError } from "../../../middleware/error_handler";
import { AiUsage, type AiFeature } from "../../../models";

export interface GeminiContent {
  role: "user" | "model";
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
}

export interface GenerateOptions {
  userId: number;
  feature: AiFeature;
  systemPrompt?: string;
  contents: GeminiContent[];
  temperature?: number;
  maxOutputTokens?: number;
  jsonMode?: boolean;
}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const utcToday = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

export const isAiConfigured = () => Boolean(env.ai.geminiApiKey);

export async function getUserAiQuota(userId: number) {
  const used = await AiUsage.count({
    where: { user_id: userId, created_at: { [Op.gte]: utcToday() } },
  });
  const limit = env.ai.dailyLimit;
  return {
    configured: isAiConfigured(),
    provider: "google",
    model: env.ai.geminiModel,
    used_today: used,
    daily_limit: limit,
    remaining_today: Math.max(0, limit - used),
  };
}

export async function generateWithGemini(opts: GenerateOptions) {
  if (!isAiConfigured()) {
    throw new AppError(503, "AI is not configured (missing GEMINI_API_KEY)");
  }

  const quota = await getUserAiQuota(opts.userId);
  if (quota.remaining_today <= 0) {
    throw new AppError(429, `Daily AI limit reached (${quota.daily_limit}/day).`);
  }

  const model = env.ai.geminiModel;
  const res = await fetch(`${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.ai.geminiApiKey },
    body: JSON.stringify({
      ...(opts.systemPrompt ? { systemInstruction: { parts: [{ text: opts.systemPrompt }] } } : {}),
      contents: opts.contents,
      generationConfig: {
        temperature: opts.temperature ?? 0.4,
        maxOutputTokens: opts.maxOutputTokens ?? 800,
        ...(opts.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    }),
  }).catch(() => {
    throw new AppError(502, "Could not reach Gemini API");
  });

  const data: any = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new AppError(res.status === 429 ? 429 : 502, data?.error?.message || "Gemini API error");
  }

  const text = (data.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();
  if (!text) throw new AppError(502, "Gemini returned an empty response");

  const inputTokens = Number(data.usageMetadata?.promptTokenCount ?? 0);
  const outputTokens = Number(data.usageMetadata?.candidatesTokenCount ?? 0);
  const estimatedCost = Number(((inputTokens * 0.15 + outputTokens * 0.6) / 1_000_000).toFixed(6));

  await AiUsage.create({
    user_id: opts.userId,
    feature: opts.feature,
    provider: "google",
    model,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    estimated_cost: estimatedCost,
  });

  return { text, model, inputTokens, outputTokens, estimatedCost };
}
