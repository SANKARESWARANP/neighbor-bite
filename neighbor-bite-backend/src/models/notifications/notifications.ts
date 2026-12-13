import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { FoodPost } from "../food/food_posts.js";
import type { Reservation } from "../reservations/reservations.js";
import type { User } from "../public/users.js";

export class Notification extends Model {
  declare notification_id: number;
  declare user_id: number;
  declare type: string;
  declare title: string;
  declare message: string;
  declare related_food_post_id: number | null;
  declare related_reservation_id: number | null;
  declare read_at: Date | null;
  declare created_at: Date;

  declare user?: User;
  declare related_food_post?: FoodPost | null;
  declare related_reservation?: Reservation | null;
}

Notification.init(
  {
    notification_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    type: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    title: {
      type: DataTypes.STRING(200),
      allowNull: false,
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    related_food_post_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "food_posts",
        key: "food_post_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    related_reservation_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "reservations",
        key: "reservation_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    read_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "notifications",
    modelName: "Notification",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [
      { fields: ["user_id", "created_at"] },
      { fields: ["user_id", "read_at"] },
    ],
  },
);
