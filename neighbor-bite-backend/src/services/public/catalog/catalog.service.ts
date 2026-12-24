import { Allergen, FoodCategory } from "../../../models";
import { cached, clearCache } from "../../../config/redis/cache";

const CATEGORIES_KEY = "catalog:categories";
const ALLERGENS_KEY = "catalog:allergens";
const CATALOG_TTL_SECONDS = 10 * 60;

export function listCategories() {
  return cached(CATEGORIES_KEY, CATALOG_TTL_SECONDS, () =>
    FoodCategory.findAll({
      where: { is_active: true },
      attributes: ["food_category_id", "name", "description", "icon", "max_shelf_life_hours"],
      // The order admins set on the categories screen.
      order: [
        ["sort_order", "ASC"],
        ["name", "ASC"],
      ],
      raw: true,
    }),
  );
}

export function listAllergens() {
  return cached(ALLERGENS_KEY, CATALOG_TTL_SECONDS, () =>
    Allergen.findAll({
      attributes: ["allergen_id", "name"],
      order: [["name", "ASC"]],
      raw: true,
    }),
  );
}

export function clearCatalogCache() {
  return clearCache(CATEGORIES_KEY, ALLERGENS_KEY);
}
