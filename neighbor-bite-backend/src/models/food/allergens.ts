import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { FoodPost } from "./food_posts.js";

export class Allergen extends Model {
  declare allergen_id: number;
  declare name: string;

  declare food_posts?: FoodPost[];
}

Allergen.init(
  {
    allergen_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
    },
  },
  {
    sequelize,
    tableName: "allergens",
    modelName: "Allergen",
    timestamps: false,
  },
);
