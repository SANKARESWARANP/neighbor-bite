import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";

export class FoodPostAllergen extends Model {
  declare food_post_id: number;
  declare allergen_id: number;
}

FoodPostAllergen.init(
  {
    food_post_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      allowNull: false,
      references: {
        model: "food_posts",
        key: "food_post_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    allergen_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      allowNull: false,
      references: {
        model: "allergens",
        key: "allergen_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  },
  {
    sequelize,
    tableName: "food_post_allergens",
    modelName: "FoodPostAllergen",
    timestamps: false,
  },
);
