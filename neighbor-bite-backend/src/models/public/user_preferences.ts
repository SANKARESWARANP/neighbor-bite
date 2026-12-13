import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "./users.js";

export class UserPreference extends Model {
  declare user_id: number;
  declare is_vegetarian: boolean | null;
  declare search_radius_km: string | number | null;
  declare created_at: Date;
  declare updated_at: Date;

  declare user?: User;
}

UserPreference.init(
  {
    user_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      allowNull: false,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    is_vegetarian: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
    },
    search_radius_km: {
      type: DataTypes.DECIMAL(5, 2),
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
    tableName: "user_preferences",
    modelName: "UserPreference",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
);
