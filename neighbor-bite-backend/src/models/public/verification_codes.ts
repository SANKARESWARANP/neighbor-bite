import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "./users.js";

export type VerificationPurpose =
  | "VERIFY_EMAIL"
  | "VERIFY_PHONE"
  | "RESET_PASSWORD"
  | "DELETE_ACCOUNT";

export class VerificationCode extends Model {
  declare verification_code_id: number;
  declare user_id: number | null;
  declare destination: string;
  declare purpose: VerificationPurpose;
  declare code_hash: string;
  declare expires_at: Date;
  declare used_at: Date | null;
  declare attempts: number;
  declare created_at: Date;

  declare user?: User | null;
}

VerificationCode.init(
  {
    verification_code_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    destination: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    purpose: {
      type: DataTypes.STRING(50),
      allowNull: false,
      validate: {
        isIn: [["VERIFY_EMAIL", "VERIFY_PHONE", "RESET_PASSWORD", "DELETE_ACCOUNT"]],
      },
    },
    code_hash: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    used_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    attempts: {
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
    tableName: "verification_codes",
    modelName: "VerificationCode",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  },
);
