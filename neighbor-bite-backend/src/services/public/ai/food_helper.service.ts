import { AppError } from "../../../middleware/error_handler";
import { Allergen, FoodCategory } from "../../../models";
import { setting } from "../settings/settings.service";
import { generateWithGemini, type GeminiContent } from "./gemini.service";

export interface FoodHelperInput {
  title?: string;
  imageBase64?: string;
  mimeType?: string;
}

export interface FoodHelperResult {
  title: string;
  description: string;
  ingredients: string;
  is_vegetarian: boolean;
  category_id: number | null;
  allergen_ids: number[];
}

const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function suggestFoodDetails(
  userId: number,
  input: FoodHelperInput,
): Promise<FoodHelperResult> {
  const title = input.title?.trim() ?? "";
  let imageBase64 = input.imageBase64?.trim() ?? "";
  const mimeType = input.mimeType?.trim() || "image/jpeg";

  if (!title && !imageBase64) {
    throw new AppError(400, "Provide a food photo or a title for AI auto-fill");
  }

  if (imageBase64 && !ALLOWED_MIMES.has(mimeType)) {
    throw new AppError(400, "Unsupported image type (use JPEG, PNG, or WebP)");
  }

  // Photo recognition is off: fall back to the title, if there is one.
  if (imageBase64 && !(await setting("ai.photo_recognition"))) {
    if (!title) {
      throw new AppError(403, "Reading photos with AI is turned off. Type the food name and try again.", "AI_OFF");
    }
    imageBase64 = "";
  }

  const [categories, allergens] = await Promise.all([
    FoodCategory.findAll({
      where: { is_active: true },
      attributes: ["food_category_id", "name"],
      order: [["sort_order", "ASC"]],
    }),
    Allergen.findAll({
      attributes: ["allergen_id", "name"],
      order: [["name", "ASC"]],
    }),
  ]);

  const categoryNames = categories.map((c) => c.name);
  const allergenNames = allergens.map((a) => a.name);

  const systemPrompt = [
    "You help neighbors post surplus food on NeighborBite.",
    "Return ONLY a JSON object with these exact keys:",
    '- "title": short, clear dish name (max 80 chars)',
    '- "description": warm, helpful 1-2 sentence description for neighbors (max 300 chars)',
    '- "ingredients": comma-separated list of main ingredients',
    '- "is_vegetarian": boolean (true if vegetarian, false if meat/fish/egg-heavy non-veg)',
    `- "category_name": pick the single best match from: ${JSON.stringify(categoryNames)}`,
    `- "allergen_names": array of likely allergens from: ${JSON.stringify(allergenNames)} (or [] if none apply)`,
  ].join("\n");

  const parts: GeminiContent["parts"] = [];
  if (imageBase64) {
    parts.push({ inlineData: { mimeType, data: imageBase64 } });
  }
  parts.push({
    text: title
      ? `Analyze this food${imageBase64 ? " photo" : ""} and title ("${title}") and return the JSON.`
      : "Analyze this food photo and return the JSON.",
  });

  const ai = await generateWithGemini({
    userId,
    feature: imageBase64 ? "RECOGNIZE" : "DESCRIBE",
    systemPrompt,
    contents: [{ role: "user", parts }],
    temperature: 0.2,
    maxOutputTokens: 500,
    jsonMode: true,
  });

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(ai.text) as Record<string, unknown>;
  } catch {
    throw new AppError(502, "AI returned invalid JSON");
  }

  const pickedCat =
    typeof parsed.category_name === "string"
      ? categories.find((c) => c.name.toLowerCase() === parsed.category_name!.toString().toLowerCase())
      : undefined;

  const pickedAllergenNames = Array.isArray(parsed.allergen_names)
    ? parsed.allergen_names.map((x) => String(x).toLowerCase())
    : [];

  const matchedAllergens = allergens
    .filter((a) => pickedAllergenNames.includes(a.name.toLowerCase()))
    .map((a) => a.allergen_id);

  return {
    title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim().slice(0, 200) : title,
    description: typeof parsed.description === "string" ? parsed.description.trim().slice(0, 2000) : "",
    ingredients: typeof parsed.ingredients === "string" ? parsed.ingredients.trim().slice(0, 1000) : "",
    is_vegetarian: typeof parsed.is_vegetarian === "boolean" ? parsed.is_vegetarian : true,
    category_id: pickedCat?.food_category_id ?? null,
    allergen_ids: matchedAllergens,
  };
}
