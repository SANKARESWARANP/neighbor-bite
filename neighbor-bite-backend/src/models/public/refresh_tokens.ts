import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "./users.js";

export class RefreshToken extends Model {
  declare refresh_token_id: number;
  declare user_id: number;
  declare token_hash: string;
  declare expires_at: Date;
  declare revoked_at: Date | null;
  declare replaced_by_token_id: number | null;
  declare created_at: Date;

  declare user?: User;
  declare replaced_by_token?: RefreshToken | null;
  declare replaces_token?: RefreshToken | null;
}

RefreshToken.init(
  {
    refresh_token_id: {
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
    token_hash: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    revoked_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    replaced_by_token_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "refresh_tokens",
        key: "refresh_token_id",
      },
      onDelete: "SET NULL",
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
    tableName: "refresh_tokens",
    modelName: "RefreshToken",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  },
);
