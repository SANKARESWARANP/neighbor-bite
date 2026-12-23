import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { Address } from "./addresses.js";
import type { AuditLog } from "./audit_logs.js";
import type { RefreshToken } from "./refresh_tokens.js";
import type { UserPreference } from "./user_preferences.js";
import type { VerificationCode } from "./verification_codes.js";

export type UserRole = "USER" | "ADMIN";
// DEACTIVATED: hidden by the user; logging in again reactivates it.
// DELETED: the user deleted their account; personal data was anonymised.
export type UserStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED" | "DELETED";

export class User extends Model {
  declare user_id: number;
  declare email: string;
  declare phone: string | null;
  declare password_hash: string;
  declare display_name: string;
  declare full_name: string | null;
  declare about: string | null;
  declare avatar_url: string | null;
  declare role: UserRole;
  declare status: UserStatus;
  declare email_verified_at: Date | null;
  declare phone_verified_at: Date | null;
  declare created_at: Date;
  declare updated_at: Date;

  declare refresh_tokens?: RefreshToken[];
  declare verification_codes?: VerificationCode[];
  declare addresses?: Address[];
  declare preferences?: UserPreference | null;
  declare audit_logs?: AuditLog[];
}

User.init(
  {
    user_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
      validate: {
        isEmail: true,
      },
    },
    phone: {
      type: DataTypes.STRING(30),
      allowNull: true,
      unique: true,
    },
    password_hash: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    display_name: {
      type: DataTypes.STRING(150),
      allowNull: false,
    },
    full_name: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },
    about: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    avatar_url: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    role: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "USER",
      validate: {
        isIn: [["USER", "ADMIN"]],
      },
    },
    status: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: "ACTIVE",
      validate: {
        isIn: [["ACTIVE", "SUSPENDED", "DEACTIVATED", "DELETED"]],
      },
    },
    email_verified_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    phone_verified_at: {
      type: DataTypes.DATE,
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
    tableName: "users",
    modelName: "User",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
);
