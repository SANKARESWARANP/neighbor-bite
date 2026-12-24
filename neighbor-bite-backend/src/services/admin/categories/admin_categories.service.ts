// Food category management for admins (wireframe A03).
//
// Categories drive the Post food form, the Find food filters and each post's
// shelf-life limit. A category that has posts can't be deleted (the posts keep
// pointing at it), but it can be deactivated: then it's hidden for new posts
// and in filters, while existing posts keep it.

import { fn, col, Op, UniqueConstraintError } from "sequelize";
import { AppError } from "../../../middleware/error_handler";
import { AuditLog, FoodCategory, FoodPost, sequelize } from "../../../models";
import { clearCatalogCache } from "../../public/catalog/catalog.service";

/** Icon names the app can draw (see the frontend's Icon component). */
export const CATEGORY_ICONS = ["flame", "bread", "leaf", "box", "snow", "star", "cup", "tag"] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

const OPEN_STATUSES = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];

export interface CategoryInput {
  name: string;
  description: string | null;
  icon: CategoryIcon | null;
  /** null = no limit (e.g. packaged food, which follows its printed date) */
  max_shelf_life_hours: number | null;
  is_active: boolean;
}

const FIELDS = ["name", "description", "icon", "max_shelf_life_hours", "is_active"] as const;

function toJson(category: FoodCategory) {
  return {
    food_category_id: category.food_category_id,
    name: category.name,
    description: category.description,
    icon: category.icon,
    max_shelf_life_hours: category.max_shelf_life_hours,
    is_active: category.is_active,
    sort_order: category.sort_order,
    updated_at: category.updated_at,
  };
}

/** Names are unique regardless of case and surrounding spaces. */
async function assertNameFree(name: string, exceptId?: number) {
  const taken = await FoodCategory.findOne({
    where: {
      [Op.and]: [
        sequelize.where(fn("LOWER", col("name")), name.toLowerCase()),
        ...(exceptId ? [{ food_category_id: { [Op.ne]: exceptId } }] : []),
      ],
    },
    attributes: ["food_category_id"],
  });
  if (taken) throw new AppError(409, "A category with this name already exists", "NAME_TAKEN");
}

/** GET /api/admin/categories: every category, with how many posts use it. */
export async function listAdminCategories() {
  const [categories, counts] = await Promise.all([
    FoodCategory.findAll({ order: [["sort_order", "ASC"], ["name", "ASC"]] }),
    FoodPost.findAll({
      attributes: [
        "category_id",
        [fn("COUNT", col("food_post_id")), "total"],
        [sequelize.literal(`SUM(status IN ('${OPEN_STATUSES.join("','")}'))`), "open"],
      ],
      group: ["category_id"],
      raw: true,
    }) as unknown as Promise<{ category_id: number; total: string | number; open: string | number }[]>,
  ]);
  const byCategory = new Map(counts.map((row) => [Number(row.category_id), row]));

  return categories.map((category) => {
    const count = byCategory.get(category.food_category_id);
    return {
      ...toJson(category),
      active_posts: Number(count?.open ?? 0),
      total_posts: Number(count?.total ?? 0),
    };
  });
}

/** POST /api/admin/categories: added at the end of the list. */
export async function createCategory(adminId: number, input: CategoryInput, ip: string | null) {
  await assertNameFree(input.name);
  try {
    const category = await sequelize.transaction(async (transaction) => {
      const last = (await FoodCategory.max<number, FoodCategory>("sort_order", { transaction })) ?? 0;
      const created = await FoodCategory.create({ ...input, sort_order: last + 1 }, { transaction });
      await AuditLog.create(
        {
          actor_user_id: adminId,
          action: "CATEGORY_CREATED",
          entity_type: "food_category",
          entity_id: created.food_category_id,
          details: { ...input },
          ip_address: ip,
        },
        { transaction },
      );
      return created;
    });
    await clearCatalogCache();
    return { ...toJson(category), active_posts: 0, total_posts: 0 };
  } catch (error) {
    // Two admins adding the same name at once.
    if (error instanceof UniqueConstraintError) throw new AppError(409, "A category with this name already exists", "NAME_TAKEN");
    throw error;
  }
}

/** PATCH /api/admin/categories/:id: only the fields sent change. */
export async function updateCategory(adminId: number, id: number, input: Partial<CategoryInput>, ip: string | null) {
  if (input.name !== undefined) await assertNameFree(input.name, id);

  try {
    const category = await sequelize.transaction(async (transaction) => {
      const found = await FoodCategory.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
      if (!found) throw new AppError(404, "Category not found", "NOT_FOUND");

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const field of FIELDS) {
        const to = input[field];
        if (to === undefined || to === found[field]) continue;
        changes[field] = { from: found[field], to };
        found.set(field, to);
      }
      if (Object.keys(changes).length === 0) return found;

      await found.save({ transaction });
      await AuditLog.create(
        {
          actor_user_id: adminId,
          action: "CATEGORY_UPDATED",
          entity_type: "food_category",
          entity_id: id,
          details: { changes },
          ip_address: ip,
        },
        { transaction },
      );
      return found;
    });
    await clearCatalogCache();

    const [total, open] = await Promise.all([
      FoodPost.count({ where: { category_id: id } }),
      FoodPost.count({ where: { category_id: id, status: OPEN_STATUSES } }),
    ]);
    return { ...toJson(category), active_posts: open, total_posts: total };
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new AppError(409, "A category with this name already exists", "NAME_TAKEN");
    throw error;
  }
}

/** DELETE /api/admin/categories/:id: only a category no post has ever used. */
export async function deleteCategory(adminId: number, id: number, ip: string | null) {
  await sequelize.transaction(async (transaction) => {
    const found = await FoodCategory.findByPk(id, { lock: transaction.LOCK.UPDATE, transaction });
    if (!found) throw new AppError(404, "Category not found", "NOT_FOUND");
    const posts = await FoodPost.count({ where: { category_id: id }, transaction });
    if (posts > 0) {
      throw new AppError(409, `${posts} post${posts === 1 ? " uses" : "s use"} this category. Deactivate it instead.`, "HAS_POSTS");
    }
    await found.destroy({ transaction });
    await AuditLog.create(
      {
        actor_user_id: adminId,
        action: "CATEGORY_DELETED",
        entity_type: "food_category",
        entity_id: id,
        details: { name: found.name },
        ip_address: ip,
      },
      { transaction },
    );
  });
  await clearCatalogCache();
  return { food_category_id: id, deleted: true };
}

/** PATCH /api/admin/categories/order { ids }: every category's id, in the new order. */
export async function reorderCategories(adminId: number, ids: number[], ip: string | null) {
  await sequelize.transaction(async (transaction) => {
    const all = await FoodCategory.findAll({
      attributes: ["food_category_id", "sort_order"],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    const existing = new Set(all.map((c) => c.food_category_id));
    if (ids.length !== existing.size || new Set(ids).size !== ids.length || ids.some((id) => !existing.has(id))) {
      // Someone added or deleted a category meanwhile: reload and try again.
      throw new AppError(409, "The list of categories has changed. Reload and try again.", "LIST_CHANGED");
    }
    for (const [index, id] of ids.entries()) {
      await FoodCategory.update({ sort_order: index + 1 }, { where: { food_category_id: id }, transaction });
    }
    await AuditLog.create(
      { actor_user_id: adminId, action: "CATEGORIES_REORDERED", entity_type: "food_category", entity_id: null, details: { ids }, ip_address: ip },
      { transaction },
    );
  });
  await clearCatalogCache();
  return listAdminCategories();
}
