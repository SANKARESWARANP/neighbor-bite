import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";

// "Hide this provider's listings from me" (set when reporting food). The
// feed and map leave out their posts for this user.
export class HiddenProvider extends Model {
  declare user_id: number;
  declare provider_id: number;
  declare created_at: Date;
}

HiddenProvider.init(
  {
    user_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: "users", key: "user_id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    provider_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: "users", key: "user_id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "hidden_providers",
    modelName: "HiddenProvider",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ fields: ["provider_id"] }],
  },
);
