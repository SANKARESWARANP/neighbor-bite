import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "../public/users.js";

export class Setting extends Model {
  declare setting_key: string;
  declare setting_value: Record<string, unknown>;
  declare updated_by: number | null;
  declare updated_at: Date;

  declare updater?: User | null;
}

Setting.init(
  {
    setting_key: {
      type: DataTypes.STRING(150),
      primaryKey: true,
      allowNull: false,
    },
    setting_value: {
      type: DataTypes.JSON,
      allowNull: false,
    },
    updated_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "settings",
    modelName: "Setting",
    timestamps: true,
    createdAt: false,
    updatedAt: "updated_at",
  },
);
