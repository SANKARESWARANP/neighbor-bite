import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { FoodPost } from "./food_posts.js";

export class FoodImage extends Model {
  declare food_image_id: number;
  declare food_post_id: number;
  declare image_url: string;
  declare sort_order: number;
  declare created_at: Date;

  declare food_post?: FoodPost;
}

FoodImage.init(
  {
    food_image_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    food_post_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "food_posts",
        key: "food_post_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    image_url: {
      type: DataTypes.STRING(500),
      allowNull: false,
    },
    sort_order: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "food_images",
    modelName: "FoodImage",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  },
);
