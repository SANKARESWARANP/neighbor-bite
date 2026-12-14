import { Op } from "sequelize";
import {
  Address,
  Allergen,
  FoodCategory,
  FoodImage,
  FoodPost,
  FoodPostAllergen,
  sequelize,
} from "../../../models";

export interface CreateFoodPostInput {
  owner_id: number;
  category_id: number;
  pickup_address_id: number;
  title: string;
  description?: string | null;
  ingredients?: string | null;
  is_vegetarian?: boolean;
  total_quantity: number;
  quantity_unit: string;
  prepared_at?: Date | null;
  available_until: Date;
  approximate_latitude?: number | null;
  approximate_longitude?: number | null;
  images?: string[];
  allergen_ids?: number[];
}

export async function createFoodPost(input: CreateFoodPostInput) {
  const category = await FoodCategory.findOne({
    where: {
      food_category_id: input.category_id,
      is_active: true,
    },
  });

  if (!category) {
    return { status: "CATEGORY_NOT_FOUND" as const };
  }

  const pickupAddress = await Address.findOne({
    where: {
      address_id: input.pickup_address_id,
      user_id: input.owner_id,
    },
  });

  if (!pickupAddress) {
    return { status: "ADDRESS_NOT_FOUND" as const };
  }

  const uniqueAllergenIds = [...new Set(input.allergen_ids ?? [])];
  if (uniqueAllergenIds.length > 0) {
    const allergens = await Allergen.findAll({
      where: {
        allergen_id: { [Op.in]: uniqueAllergenIds },
      },
      attributes: ["allergen_id"],
    });

    if (allergens.length !== uniqueAllergenIds.length) {
      return { status: "ALLERGEN_NOT_FOUND" as const };
    }
  }

  const createdPost = await sequelize.transaction(async (transaction) => {
    const foodPost = await FoodPost.create(
      {
        owner_id: input.owner_id,
        category_id: input.category_id,
        pickup_address_id: input.pickup_address_id,
        title: input.title,
        description: input.description ?? null,
        ingredients: input.ingredients ?? null,
        is_vegetarian: input.is_vegetarian ?? false,
        total_quantity: input.total_quantity,
        available_quantity: input.total_quantity,
        reserved_quantity: 0,
        collected_quantity: 0,
        quantity_unit: input.quantity_unit,
        prepared_at: input.prepared_at ?? null,
        available_until: input.available_until,
        status: "AVAILABLE",
        approximate_latitude:
          input.approximate_latitude ?? pickupAddress.latitude ?? null,
        approximate_longitude:
          input.approximate_longitude ?? pickupAddress.longitude ?? null,
      },
      { transaction },
    );

    if (input.images && input.images.length > 0) {
      await FoodImage.bulkCreate(
        input.images.map((imageUrl, index) => ({
          food_post_id: foodPost.food_post_id,
          image_url: imageUrl,
          sort_order: index,
        })),
        { transaction },
      );
    }

    if (uniqueAllergenIds.length > 0) {
      await FoodPostAllergen.bulkCreate(
        uniqueAllergenIds.map((allergenId) => ({
          food_post_id: foodPost.food_post_id,
          allergen_id: allergenId,
        })),
        { transaction },
      );
    }

    return foodPost;
  });

  const populatedPost = await FoodPost.findByPk(createdPost.food_post_id, {
    include: ["category", "pickup_address", "images", "allergens"],
  });

  return {
    status: "CREATED" as const,
    foodPost: populatedPost ?? createdPost,
  };
}
