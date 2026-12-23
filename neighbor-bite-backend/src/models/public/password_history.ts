import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "./users.js";

// A user's previous password hashes, newest first by created_at. Used to
// stop a password reset from reusing one of the last few passwords. The
// current password stays in users.password_hash; only replaced ones land here.
export class PasswordHistory extends Model {
  declare password_history_id: number;
  declare user_id: number;
  declare password_hash: string;
  declare created_at: Date;

  declare user?: User;
}

PasswordHistory.init(
  {
    password_history_id: {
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
    password_hash: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "password_history",
    modelName: "PasswordHistory",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ fields: ["user_id", "created_at"] }],
  },
);
