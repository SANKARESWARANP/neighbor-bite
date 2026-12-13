import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "../public/users.js";

export class IdempotencyKey extends Model {
  declare idempotency_key_id: number;
  declare user_id: number;
  declare idempotency_key: string;
  declare request_hash: string;
  declare response_status: number | null;
  declare response_body: Record<string, unknown> | null;
  declare created_at: Date;
  declare expires_at: Date;

  declare user?: User;
}

IdempotencyKey.init(
  {
    idempotency_key_id: {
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
    idempotency_key: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    request_hash: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    response_status: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    response_body: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
  },
  {
    sequelize,
    tableName: "idempotency_keys",
    modelName: "IdempotencyKey",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ unique: true, fields: ["user_id", "idempotency_key"] }],
  },
);
