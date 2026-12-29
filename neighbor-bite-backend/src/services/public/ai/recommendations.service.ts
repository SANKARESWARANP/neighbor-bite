import { Op } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { FoodPost, Reservation } from "../../../models";
import { generateWithGemini } from "./gemini.service";

export interface RecommendedPick {
  food_post_id: number;
  title: string;
  is_vegetarian: boolean;
  available_quantity: number;
  quantity_unit: string;
  available_until: Date;
  reason: string;
}

export interface RecommendationsResult {
  summary: string;
  picks: RecommendedPick[];
}

export async function getFoodRecommendations(
  userId: number,
  opts: { vegOnly?: boolean } = {},
): Promise<RecommendationsResult> {
  const [candidates, pastReservations] = await Promise.all([
    FoodPost.findAll({
      where: {
        status: { [Op.in]: ["AVAILABLE", "PARTIALLY_RESERVED"] },
        moderation: null,
        available_until: { [Op.gt]: new Date() },
        owner_id: { [Op.ne]: userId },
        ...(opts.vegOnly ? { is_vegetarian: true } : {}),
      },
      attributes: [
        "food_post_id",
        "title",
        "description",
        "is_vegetarian",
        "available_quantity",
        "quantity_unit",
        "available_until",
      ],
      order: [["available_until", "ASC"]],
      limit: 12,
    }),
    Reservation.findAll({
      where: { receiver_id: userId },
      include: [{ model: FoodPost, as: "food_post", attributes: ["title", "is_vegetarian"] }],
      order: [["created_at", "DESC"]],
      limit: 5,
    }),
  ]);

  if (candidates.length === 0) {
    return {
      summary: "No live food listings from other neighbors right now.",
      picks: [],
    };
  }

  const pastTitles = pastReservations
    .map((r) => r.food_post?.title)
    .filter((t): t is string => Boolean(t));

  const candidateJson = candidates.map((c) => ({
    id: c.food_post_id,
    title: c.title,
    veg: c.is_vegetarian,
    qty: `${c.available_quantity} ${c.quantity_unit}`,
    until: c.available_until,
  }));

  const systemPrompt = [
    "You recommend surplus food listings to a NeighborBite user.",
    "Return ONLY JSON with:",
    '- "summary": 1 short friendly sentence summarizing the best picks',
    '- "picks": array of up to 3 objects { "food_post_id": number, "reason": short 6-12 word reason }',
    "Prioritize items expiring soonest and matching the user's past tastes if any.",
    "Only pick IDs from the provided candidates.",
  ].join("\n");

  const ai = await generateWithGemini({
    userId,
    feature: "RECOMMEND",
    systemPrompt,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: JSON.stringify({
              veg_only: Boolean(opts.vegOnly),
              recent_tastes: pastTitles,
              candidates: candidateJson,
            }),
          },
        ],
      },
    ],
    temperature: 0.3,
    maxOutputTokens: 450,
    jsonMode: true,
  });

  let parsed: { summary?: unknown; picks?: unknown };
  try {
    parsed = JSON.parse(ai.text) as { summary?: unknown; picks?: unknown };
  } catch {
    throw new AppError(502, "AI returned invalid JSON");
  }

  const byId = new Map(candidates.map((c) => [c.food_post_id, c]));
  const rawPicks = Array.isArray(parsed.picks) ? parsed.picks : [];
  const picks: RecommendedPick[] = [];

  for (const entry of rawPicks) {
    if (!entry || typeof entry !== "object") continue;
    const id = Number((entry as { food_post_id?: unknown }).food_post_id);
    const post = byId.get(id);
    if (!post || picks.some((p) => p.food_post_id === id)) continue;
    const reason = String((entry as { reason?: unknown }).reason ?? "Good match nearby").trim();
    picks.push({
      food_post_id: post.food_post_id,
      title: post.title,
      is_vegetarian: post.is_vegetarian,
      available_quantity: post.available_quantity,
      quantity_unit: post.quantity_unit,
      available_until: post.available_until,
      reason: reason || "Good match nearby",
    });
    if (picks.length >= 3) break;
  }

  return {
    summary: typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary.trim() : "Top picks for you:",
    picks,
  };
}
