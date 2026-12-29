import { col, fn } from "sequelize";
import {
  Address,
  Allergen,
  FoodCategory,
  FoodImage,
  FoodPost,
  FoodPostAllergen,
  Reservation,
  Review,
  sequelize,
  User,
} from "../../../models";
import type { FoodPostStatus, ReservationStatus, UserRole } from "../../../models";
import { AppError } from "../../../middleware/error_handler";
import { deleteFoodImages, saveFoodImages } from "../../../middleware/upload";
import { distanceKm, findOrigin } from "./food_feed.service";
import { ratingWhere } from "../reviews/ratings";
import { setting } from "../settings/settings.service";

const HOUR_MS = 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export interface CreateFoodPostInput {
  title: string;
  description: string | null;
  ingredients: string | null;
  category_id: number;
  pickup_address_id: number;
  is_vegetarian: boolean;
  total_quantity: number;
  quantity_unit: string;
  prepared_at: Date | null;
  available_until: Date;
  allergen_ids: number[];
}

// Round to 2 decimals (about 1 km) so the exact pickup spot stays private
// until someone has reserved.
export function approximate(coordinate: string | number) {
  return Math.round(Number(coordinate) * 100) / 100;
}

/**
 * The timing rules for a post, used when creating and editing it: the deadline
 * is in the future and after preparation, and within the category's shelf life.
 */
export function checkTiming(
  category: { name: string; max_shelf_life_hours: number | null },
  preparedAt: Date | null,
  availableUntil: Date,
) {
  const now = Date.now();
  const until = availableUntil.getTime();
  const prepared = preparedAt?.getTime() ?? null;

  if (until <= now) {
    throw new AppError(400, "available_until must be in the future");
  }
  if (prepared !== null) {
    if (prepared > now + CLOCK_SKEW_MS) {
      throw new AppError(400, "prepared_at cannot be in the future");
    }
    if (until <= prepared) {
      throw new AppError(400, "available_until must be after prepared_at");
    }
  }
  if (category.max_shelf_life_hours) {
    if (prepared === null) {
      throw new AppError(400, `prepared_at is required for ${category.name}`);
    }
    if (until > prepared + category.max_shelf_life_hours * HOUR_MS) {
      throw new AppError(
        400,
        `${category.name} can be available for at most ${category.max_shelf_life_hours} hours after preparation`,
      );
    }
  }
}

export function getFoodPost(foodPostId: number) {
  return FoodPost.findByPk(foodPostId, {
    include: [
      { model: FoodCategory, as: "category", attributes: ["food_category_id", "name"] },
      { model: FoodImage, as: "images", attributes: ["food_image_id", "image_url", "sort_order"] },
      { model: Allergen, as: "allergens", attributes: ["allergen_id", "name"], through: { attributes: [] } },
    ],
    order: [[{ model: FoodImage, as: "images" }, "sort_order", "ASC"]],
  });
}

export interface Viewer {
  id: number;
  role: UserRole;
}

// Anyone can open a post while it can still be reserved.
const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];
const RESERVABLE_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED"];
// A receiver sees the exact pickup address once they hold one of these.
const ADDRESS_STATUSES: ReservationStatus[] = ["ACTIVE", "COMPLETED"];

// GET /api/foods/:id. Closed posts (completed, cancelled, expired) stay visible
// only to the owner, admins and people who reserved from them; for everyone
// else they are "not found".
export async function getFoodDetails(
  foodPostId: number,
  viewer?: Viewer,
  device: { latitude: number | null; longitude: number | null } = { latitude: null, longitude: null },
) {
  const post = await FoodPost.findByPk(foodPostId, {
    include: [
      { model: FoodCategory, as: "category", attributes: ["food_category_id", "name"] },
      { model: FoodImage, as: "images", attributes: ["food_image_id", "image_url", "sort_order"] },
      { model: Allergen, as: "allergens", attributes: ["allergen_id", "name"], through: { attributes: [] } },
      { model: User, as: "owner", attributes: ["user_id", "display_name", "avatar_url", "status"] },
      {
        model: Address,
        as: "pickup_address",
        attributes: ["label", "address_line", "city", "latitude", "longitude"],
      },
    ],
    order: [[{ model: FoodImage, as: "images" }, "sort_order", "ASC"]],
  });
  if (!post) {
    throw new AppError(404, "Food post not found");
  }

  const isOwner = viewer?.id === post.owner_id;
  const isAdmin = viewer?.role === "ADMIN";
  const myReservation =
    viewer && !isOwner
      ? await Reservation.findOne({
          where: { food_post_id: post.food_post_id, receiver_id: viewer.id },
          attributes: ["reservation_id", "quantity", "status", "expires_at", "created_at"],
          order: [["created_at", "DESC"]],
        })
      : null;

  if (!OPEN_STATUSES.includes(post.status) && !isOwner && !isAdmin && !myReservation) {
    throw new AppError(404, "Food post not found");
  }
  // Hidden or removed by an admin: only the owner, admins and people who
  // reserved can still open it.
  if (post.moderation && !isOwner && !isAdmin && !myReservation) {
    throw new AppError(404, "Food post not found");
  }

  const showExactAddress =
    isOwner || isAdmin || (myReservation !== null && ADDRESS_STATUSES.includes(myReservation.status));

  const ratings = (await Review.findOne({
    where: { reviewee_id: post.owner_id, ...ratingWhere("PROVIDER") },
    attributes: [
      [fn("AVG", col("rating")), "average"],
      [fn("COUNT", col("review_id")), "count"],
    ],
    raw: true,
  })) as unknown as { average: string | number | null; count: string | number } | null;

  const { owner, pickup_address, approximate_latitude, approximate_longitude, moderation_reason, ...details } = post.get({
    plain: true,
  });

  const pickup = showExactAddress
    ? {
        exact: true,
        label: pickup_address.label,
        address_line: pickup_address.address_line,
        city: pickup_address.city,
        latitude: Number(pickup_address.latitude),
        longitude: Number(pickup_address.longitude),
      }
    : {
        exact: false,
        city: pickup_address.city,
        latitude: Number(approximate_latitude),
        longitude: Number(approximate_longitude),
      };

  // Deactivated, suspended or deleted owners are hidden from everyone but admins.
  const ownerActive = owner.status === "ACTIVE";
  const hideOwner = !ownerActive && !isAdmin;

  const canReserve =
    viewer !== undefined &&
    !isOwner &&
    ownerActive &&
    RESERVABLE_STATUSES.includes(post.status) &&
    !post.moderation &&
    post.available_quantity > 0 &&
    post.available_until.getTime() > Date.now() &&
    myReservation?.status !== "ACTIVE";

  // Measured to the rounded spot, like the feed, so it never reveals the exact address.
  const origin = await findOrigin(device, viewer?.id);
  const distance_km =
    origin && approximate_latitude != null && approximate_longitude != null
      ? distanceKm(origin, {
          latitude: Number(approximate_latitude),
          longitude: Number(approximate_longitude),
        })
      : null;

  return {
    ...details,
    // The reason is internal: admins only.
    ...(isAdmin ? { moderation_reason } : {}),
    distance_km,
    pickup,
    provider: {
      user_id: owner.user_id,
      display_name: hideOwner ? "Inactive user" : owner.display_name,
      avatar_url: hideOwner ? null : owner.avatar_url,
      rating: ratings?.average != null ? Math.round(Number(ratings.average) * 10) / 10 : null,
      review_count: Number(ratings?.count ?? 0),
    },
    viewer: {
      is_owner: isOwner,
      can_reserve: canReserve,
      my_reservation: myReservation,
    },
  };
}

export async function createFoodPost(
  ownerId: number,
  input: CreateFoodPostInput,
  files: Express.Multer.File[],
) {
  const category = await FoodCategory.findOne({
    where: { food_category_id: input.category_id, is_active: true },
  });
  if (!category) {
    throw new AppError(400, "Category not found");
  }

  const address = await Address.findOne({
    where: { address_id: input.pickup_address_id, user_id: ownerId },
  });
  if (!address) {
    throw new AppError(400, "Pickup address not found");
  }
  if (address.latitude == null || address.longitude == null) {
    throw new AppError(400, "Pickup address needs a map location (latitude and longitude)");
  }

  checkTiming(category, input.prepared_at, input.available_until);
  const minMinutes = await setting("listings.min_minutes_before_deadline");
  // One minute of slack: the form's times have no seconds.
  if (input.available_until.getTime() < Date.now() + (minMinutes - 1) * 60 * 1000) {
    throw new AppError(400, `The collection deadline must be at least ${minMinutes} minutes from now`);
  }

  const allergenIds = [...new Set(input.allergen_ids)];
  if (allergenIds.length > 0) {
    const found = await Allergen.count({ where: { allergen_id: allergenIds } });
    if (found !== allergenIds.length) {
      throw new AppError(400, "One or more allergens were not found");
    }
  }

  // Everything is valid: save the photos, then the post. If the database
  // part fails, delete the photos again.
  const imageUrls = await saveFoodImages(files);
  try {
    const foodPostId = await sequelize.transaction(async (transaction) => {
      const post = await FoodPost.create(
        {
          owner_id: ownerId,
          category_id: category.food_category_id,
          pickup_address_id: address.address_id,
          title: input.title,
          description: input.description,
          ingredients: input.ingredients,
          is_vegetarian: input.is_vegetarian,
          total_quantity: input.total_quantity,
          available_quantity: input.total_quantity,
          reserved_quantity: 0,
          collected_quantity: 0,
          quantity_unit: input.quantity_unit,
          prepared_at: input.prepared_at,
          available_until: input.available_until,
          status: "AVAILABLE",
          approximate_latitude: approximate(address.latitude!),
          approximate_longitude: approximate(address.longitude!),
        },
        { transaction },
      );

      await FoodImage.bulkCreate(
        imageUrls.map((image_url, sort_order) => ({
          food_post_id: post.food_post_id,
          image_url,
          sort_order,
        })),
        { transaction },
      );

      if (allergenIds.length > 0) {
        await FoodPostAllergen.bulkCreate(
          allergenIds.map((allergen_id) => ({ food_post_id: post.food_post_id, allergen_id })),
          { transaction },
        );
      }

      return post.food_post_id;
    });

    return getFoodPost(foodPostId);
  } catch (error) {
    await deleteFoodImages(imageUrls);
    throw error;
  }
}
