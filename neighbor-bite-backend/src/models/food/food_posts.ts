import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { Notification } from "../notifications/notifications.js";
import type { Report } from "../reports/reports.js";
import type { Reservation } from "../reservations/reservations.js";
import type { Address } from "../public/addresses.js";
import type { User } from "../public/users.js";
import type { Allergen } from "./allergens.js";
import type { FoodCategory } from "./food_categories.js";
import type { FoodImage } from "./food_images.js";

export type FoodPostStatus =
  | "AVAILABLE"
  | "PARTIALLY_RESERVED"
  | "FULLY_RESERVED"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED";
export type PostModeration = "HIDDEN" | "REMOVED";

export class FoodPost extends Model {
  declare food_post_id: number;
  declare owner_id: number;
  declare category_id: number;
  declare pickup_address_id: number;
  declare title: string;
  declare description: string | null;
  declare ingredients: string | null;
  declare is_vegetarian: boolean;
  declare total_quantity: number;
  declare available_quantity: number;
  declare reserved_quantity: number;
  declare collected_quantity: number;
  declare quantity_unit: string;
  declare prepared_at: Date | null;
  declare available_until: Date;
  declare status: FoodPostStatus;
  /**
   * Set by admins. HIDDEN: out of the feed and map, can't be reserved, can be
   * unhidden. REMOVED: emergency removal (cancelled too); final.
   */
  declare moderation: PostModeration | null;
  /** Internal: why an admin hid or removed it */
  declare moderation_reason: string | null;
  declare moderated_at: Date | null;
  declare approximate_latitude: string | number | null;
  declare approximate_longitude: string | number | null;
  declare created_at: Date;
  declare updated_at: Date;

  declare owner?: User;
  declare category?: FoodCategory;
  declare pickup_address?: Address;
  declare images?: FoodImage[];
  declare allergens?: Allergen[];
  declare reservations?: Reservation[];
  declare notifications?: Notification[];
  declare reports?: Report[];
}

FoodPost.init(
  {
    food_post_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    owner_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    category_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "food_categories",
        key: "food_category_id",
      },
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    },
    pickup_address_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "addresses",
        key: "address_id",
      },
      onDelete: "RESTRICT",
      onUpdate: "CASCADE",
    },
    title: {
      type: DataTypes.STRING(200),
      allowNull: false,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    ingredients: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    is_vegetarian: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    total_quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    available_quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    reserved_quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    collected_quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    quantity_unit: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    prepared_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    available_until: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    moderation: {
      type: DataTypes.STRING(20),
      allowNull: true,
      validate: { isIn: [["HIDDEN", "REMOVED"]] },
    },
    moderation_reason: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    moderated_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "AVAILABLE",
      validate: {
        isIn: [
          [
            "AVAILABLE",
            "PARTIALLY_RESERVED",
            "FULLY_RESERVED",
            "COMPLETED",
            "CANCELLED",
            "EXPIRED",
          ],
        ],
      },
    },
    approximate_latitude: {
      type: DataTypes.DECIMAL(10, 7),
      allowNull: true,
    },
    approximate_longitude: {
      type: DataTypes.DECIMAL(10, 7),
      allowNull: true,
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
    tableName: "food_posts",
    modelName: "FoodPost",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    indexes: [
      { fields: ["owner_id", "created_at"] },
      { fields: ["category_id", "status", "available_until"] },
      { fields: ["status", "available_until"] },
      // The map's area search.
      { fields: ["approximate_latitude", "approximate_longitude"] },
    ],
  },
);
