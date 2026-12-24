import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { FoodPost } from "./food_posts.js";

export class FoodCategory extends Model {
  declare food_category_id: number;
  declare name: string;
  declare description: string | null;
  /** One of CATEGORY_ICONS (an icon name the app knows) */
  declare icon: string | null;
  /** Position in lists: lowest first, then by name */
  declare sort_order: number;
  declare max_shelf_life_hours: number | null;
  declare is_active: boolean;
  declare created_at: Date;
  declare updated_at: Date;

  declare food_posts?: FoodPost[];
}

FoodCategory.init(
  {
    food_category_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    icon: {
      type: DataTypes.STRING(30),
      allowNull: true,
    },
    sort_order: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    max_shelf_life_hours: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    is_active: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "food_categories",
    modelName: "FoodCategory",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
);
