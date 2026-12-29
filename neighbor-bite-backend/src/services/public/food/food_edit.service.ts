import { Op } from "sequelize";
import {
  Address,
  Allergen,
  AuditLog,
  FoodCategory,
  FoodImage,
  FoodPost,
  FoodPostAllergen,
  Reservation,
  sequelize,
} from "../../../models";
import type { FoodPostStatus } from "../../../models";
import { AppError } from "../../../middleware/error_handler";
import { deleteFoodImages, saveFoodImages } from "../../../middleware/upload";
import { nextPostStatus } from "../reservations/reservation.service";
import { approximate, checkTiming } from "./food.service";
import { expireOverduePosts } from "../expiry/expiry.service";
import { notify } from "../notifications/notify.service";
import { setting } from "../settings/settings.service";
import { editRules } from "./my_food_posts.service";

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];

export type PhotoSlot = { existing: number } | { upload: number };

export interface UpdateFoodPostInput {
  title?: string;
  description?: string | null;
  ingredients?: string | null;
  category_id?: number;
  pickup_address_id?: number;
  is_vegetarian?: boolean;
  total_quantity?: number;
  quantity_unit?: string;
  prepared_at?: Date | null;
  available_until?: Date;
  allergen_ids?: number[];
  photos?: PhotoSlot[];
}

const SAFETY_FIELDS = ["is_vegetarian", "prepared_at", "ingredients", "allergen_ids", "category_id", "quantity_unit"] as const;

const sameTime = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);
const sameIds = (a: number[], b: number[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

// PATCH /api/foods/:id (the post's owner, while the post is open).
export async function updateFoodPost(
  ownerId: number,
  foodPostId: number,
  input: UpdateFoodPostInput,
  files: Express.Multer.File[],
) {
  // A post past its deadline becomes EXPIRED here, so it's refused below.
  await expireOverduePosts({ food_post_id: foodPostId, owner_id: ownerId });

  const uploadSlots = (input.photos ?? []).filter((slot): slot is { upload: number } => "upload" in slot);
  if (files.length > 0 && !input.photos) {
    throw new AppError(400, "Send photo_order with the new images");
  }
  if (input.photos) {
    if (input.photos.length < 1) throw new AppError(400, "A post needs at least 1 photo");
    const used = uploadSlots.map((slot) => slot.upload).sort((a, b) => a - b);
    if (used.length !== files.length || used.some((n, i) => n !== i)) {
      throw new AppError(400, "photo_order must use every uploaded image exactly once");
    }
  }

  // Checks that don't need the lock, so nothing is saved for a request that will fail anyway.
  const address =
    input.pickup_address_id !== undefined
      ? await Address.findOne({ where: { address_id: input.pickup_address_id, user_id: ownerId } })
      : null;
  if (input.pickup_address_id !== undefined) {
    if (!address) throw new AppError(400, "Pickup address not found");
    if (address.latitude == null || address.longitude == null) {
      throw new AppError(400, "Pickup address needs a map location (latitude and longitude)");
    }
  }
  if (input.allergen_ids) {
    input.allergen_ids = [...new Set(input.allergen_ids)];
    const found = await Allergen.count({ where: { allergen_id: input.allergen_ids } });
    if (found !== input.allergen_ids.length) throw new AppError(400, "One or more allergens were not found");
  }

  const maxPhotos = await setting("listings.max_photos");

  // Save new photos first; if anything below fails, they are deleted again.
  const newUrls = files.length > 0 ? await saveFoodImages(files) : [];
  let removedUrls: string[] = [];

  try {
    const result = await sequelize.transaction(async (transaction) => {
      const post = await FoodPost.findOne({
        where: { food_post_id: foodPostId, owner_id: ownerId },
        include: [
          { model: Allergen, as: "allergens", attributes: ["allergen_id"], through: { attributes: [] } },
          { model: FoodImage, as: "images", attributes: ["food_image_id", "image_url", "sort_order"] },
        ],
        lock: transaction.LOCK.UPDATE,
        transaction,
      });

      if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");
      if (!OPEN_STATUSES.includes(post.status)) {
        throw new AppError(409, "Only an active post can be edited", "NOT_OPEN");
      }

      const activeCount = await Reservation.count({
        where: { food_post_id: foodPostId, status: "ACTIVE" },
        transaction,
      });
      const rules = editRules(post, activeCount);
      const currentAllergens = (post.allergens ?? []).map((a) => a.allergen_id);

      // ----- What actually changes -----
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      const differs: Record<(typeof SAFETY_FIELDS)[number], boolean> = {
        is_vegetarian: input.is_vegetarian !== undefined && input.is_vegetarian !== post.is_vegetarian,
        prepared_at: input.prepared_at !== undefined && !sameTime(input.prepared_at, post.prepared_at),
        ingredients: input.ingredients !== undefined && input.ingredients !== post.ingredients,
        allergen_ids: input.allergen_ids !== undefined && !sameIds(input.allergen_ids, currentAllergens),
        category_id: input.category_id !== undefined && input.category_id !== post.category_id,
        quantity_unit: input.quantity_unit !== undefined && input.quantity_unit !== post.quantity_unit,
      };
      if (rules.safety_locked) {
        const locked = SAFETY_FIELDS.filter((field) => differs[field]);
        if (locked.length > 0) {
          throw new AppError(
            409,
            `Someone has already reserved this food, so ${locked.join(", ")} can't be changed. ` +
              "If it's wrong, cancel the post and create a new one.",
            "SAFETY_LOCKED",
            { fields: locked },
          );
        }
      }

      // Category and timing are checked together, with the values the post will end up with.
      const category =
        input.category_id !== undefined && differs.category_id
          ? await FoodCategory.findOne({ where: { food_category_id: input.category_id, is_active: true }, transaction })
          : await FoodCategory.findByPk(post.category_id, { transaction });
      if (!category) throw new AppError(400, "Category not found");

      const preparedAt = input.prepared_at !== undefined ? input.prepared_at : post.prepared_at;
      const availableUntil = input.available_until ?? post.available_until;
      const deadlineChanged = !sameTime(availableUntil, post.available_until);
      if (deadlineChanged || differs.prepared_at || differs.category_id) {
        checkTiming(category, preparedAt, availableUntil);
      }
      if (deadlineChanged && availableUntil < post.available_until && !rules.deadline_can_move_earlier) {
        throw new AppError(
          409,
          "People have active reservations, so the deadline can only be extended, not moved earlier",
          "DEADLINE_EARLIER",
        );
      }

      // ----- Apply -----
      const set = <K extends keyof FoodPost>(field: K, value: FoodPost[K]) => {
        const from: unknown = post[field];
        const to: unknown = value;
        const same = from instanceof Date && to instanceof Date ? sameTime(from, to) : from === to;
        if (same) return;
        changes[field as string] = { from, to: value };
        post[field] = value;
      };

      if (input.title !== undefined) set("title", input.title);
      if (input.description !== undefined) set("description", input.description);
      if (input.ingredients !== undefined) set("ingredients", input.ingredients);
      if (input.is_vegetarian !== undefined) set("is_vegetarian", input.is_vegetarian);
      if (input.quantity_unit !== undefined) set("quantity_unit", input.quantity_unit);
      if (differs.category_id) set("category_id", category.food_category_id);
      if (input.prepared_at !== undefined) set("prepared_at", preparedAt);
      if (deadlineChanged) set("available_until", availableUntil);

      const addressChanged = address !== null && address.address_id !== post.pickup_address_id;
      if (addressChanged) {
        set("pickup_address_id", address.address_id);
        set("approximate_latitude", approximate(address.latitude!));
        set("approximate_longitude", approximate(address.longitude!));
      }

      if (input.total_quantity !== undefined && input.total_quantity !== post.total_quantity) {
        const taken = post.reserved_quantity + post.collected_quantity;
        if (input.total_quantity < taken) {
          throw new AppError(
            400,
            `The quantity can't be less than ${taken} (${post.reserved_quantity} reserved + ${post.collected_quantity} collected)`,
            "QUANTITY_TOO_LOW",
          );
        }
        set("total_quantity", input.total_quantity);
        post.available_quantity = input.total_quantity - taken;
        post.status = nextPostStatus(post);
      }
      await post.save({ transaction });

      if (differs.allergen_ids) {
        changes.allergen_ids = { from: currentAllergens, to: input.allergen_ids };
        await FoodPostAllergen.destroy({ where: { food_post_id: foodPostId }, transaction });
        if (input.allergen_ids!.length > 0) {
          await FoodPostAllergen.bulkCreate(
            input.allergen_ids!.map((allergen_id) => ({ food_post_id: foodPostId, allergen_id })),
            { transaction },
          );
        }
      }

      // ----- Photos -----
      if (input.photos) {
        const current = new Map((post.images ?? []).map((image) => [image.food_image_id, image]));
        // A post made when more photos were allowed can keep the ones it has.
        const allowed = Math.max(maxPhotos, current.size);
        if (input.photos.length > allowed) throw new AppError(400, `A post can have up to ${allowed} photos`);
        const kept = input.photos.filter((slot): slot is { existing: number } => "existing" in slot).map((s) => s.existing);
        if (kept.some((id) => !current.has(id)) || new Set(kept).size !== kept.length) {
          throw new AppError(400, "photo_order lists a photo that isn't on this post");
        }
        const removed = [...current.values()].filter((image) => !kept.includes(image.food_image_id));
        const before = (post.images ?? []).sort((a, b) => a.sort_order - b.sort_order).map((i) => i.food_image_id);

        if (removed.length > 0) {
          await FoodImage.destroy({ where: { food_image_id: removed.map((i) => i.food_image_id) }, transaction });
        }
        const after: (number | string)[] = [];
        for (const [sort_order, slot] of input.photos.entries()) {
          if ("existing" in slot) {
            await FoodImage.update({ sort_order }, { where: { food_image_id: slot.existing }, transaction });
            after.push(slot.existing);
          } else {
            const image = await FoodImage.create(
              { food_post_id: foodPostId, image_url: newUrls[slot.upload], sort_order },
              { transaction },
            );
            after.push(image.food_image_id);
          }
        }
        if (before.join() !== after.join()) changes.photos = { from: before, to: after };
        removedUrls = removed.map((image) => image.image_url);
      }

      const changed = Object.keys(changes);
      if (changed.length === 0) return { food_post_id: foodPostId, changed, notified: 0 };

      // Active reservations end when the post does.
      if (deadlineChanged) {
        await Reservation.update(
          { expires_at: availableUntil },
          { where: { food_post_id: foodPostId, status: "ACTIVE", expires_at: { [Op.ne]: availableUntil } }, transaction },
        );
      }

      await AuditLog.create(
        {
          actor_user_id: ownerId,
          action: "FOOD_POST_UPDATED",
          entity_type: "food_post",
          entity_id: foodPostId,
          details: { changes },
        },
        { transaction },
      );

      let notified = 0;
      if ((addressChanged || deadlineChanged) && activeCount > 0) {
        const active = await Reservation.findAll({
          where: { food_post_id: foodPostId, status: "ACTIVE" },
          attributes: ["reservation_id", "receiver_id"],
          transaction,
        });
        const what = [
          addressChanged && "the pickup location",
          deadlineChanged && "the collection deadline",
        ]
          .filter(Boolean)
          .join(" and ");
        await notify(
          active.map((r) => ({
            user_id: r.receiver_id,
            type: "FOOD_POST_CHANGED",
            title: "A food post you reserved has changed",
            message: `The provider changed ${what} for ${post.title}. Check your reservation for the details.`,
            related_food_post_id: foodPostId,
            related_reservation_id: r.reservation_id,
          })),
          transaction,
        );
        notified = active.length;
      }

      return { food_post_id: foodPostId, changed, notified };
    });

    // The database no longer points at these files.
    if (removedUrls.length > 0) await deleteFoodImages(removedUrls);
    return result;
  } catch (error) {
    await deleteFoodImages(newUrls);
    throw error;
  }
}
