import { FoodCategory } from "../../../models";

export const DEFAULT_FOOD_CATEGORIES = [
  {
    name: "Cooked Meals",
    description: "Home-cooked or freshly prepared hot meals",
    max_shelf_life_hours: 24,
  },
  {
    name: "Bakery & Bread",
    description: "Bread, pastries, cakes, and baked goods",
    max_shelf_life_hours: 48,
  },
  {
    name: "Fruits & Vegetables",
    description: "Fresh produce, fruits, and vegetables",
    max_shelf_life_hours: 72,
  },
  {
    name: "Dairy & Eggs",
    description: "Milk, cheese, yogurt, and eggs",
    max_shelf_life_hours: 48,
  },
  {
    name: "Packaged & Dry Goods",
    description: "Sealed snacks, grains, pasta, and canned foods",
    max_shelf_life_hours: 720,
  },
  {
    name: "Beverages",
    description: "Juices, tea, coffee, and bottled drinks",
    max_shelf_life_hours: 72,
  },
  {
    name: "Desserts & Sweets",
    description: "Sweets, puddings, and dessert items",
    max_shelf_life_hours: 48,
  },
] as const;

export async function getActiveFoodCategories() {
  const existingCount = await FoodCategory.count();

  if (existingCount === 0) {
    await FoodCategory.bulkCreate(
      DEFAULT_FOOD_CATEGORIES.map((category) => ({
        ...category,
        is_active: true,
      })),
      { ignoreDuplicates: true },
    );
  }

  return FoodCategory.findAll({
    where: { is_active: true },
    attributes: [
      "food_category_id",
      "name",
      "description",
      "max_shelf_life_hours",
    ],
    order: [["food_category_id", "ASC"]],
  });
}
