import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "./users.js";

export type SuspensionReason = "NO_SHOWS" | "UNSAFE_FOOD" | "FRAUD_SPAM" | "HARASSMENT" | "OTHER";

// One row per suspension an admin made. users.status = SUSPENDED is what
// blocks the account; this row says why, for how long, and who did it.
// until = null means permanent. lifted_at is set when it ends, whether an
// admin reactivated the user (lifted_by) or the time ran out (lifted_by null).
export class UserSuspension extends Model {
  declare user_suspension_id: number;
  declare user_id: number;
  declare reason: SuspensionReason;
  declare note: string | null;
  declare until: Date | null;
  declare suspended_by: number | null;
  declare lifted_at: Date | null;
  declare lifted_by: number | null;
  declare created_at: Date;

  declare user?: User;
  declare suspender?: User | null;
  declare lifter?: User | null;
}

const userKey = (onDelete: "CASCADE" | "SET NULL", allowNull: boolean) => ({
  type: DataTypes.INTEGER,
  allowNull,
  references: { model: "users", key: "user_id" },
  onDelete,
  onUpdate: "CASCADE",
});

UserSuspension.init(
  {
    user_suspension_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    user_id: userKey("CASCADE", false),
    reason: {
      type: DataTypes.STRING(40),
      allowNull: false,
      validate: {
        isIn: [["NO_SHOWS", "UNSAFE_FOOD", "FRAUD_SPAM", "HARASSMENT", "OTHER"]],
      },
    },
    note: {
      type: DataTypes.STRING(1000),
      allowNull: true,
    },
    until: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    suspended_by: userKey("SET NULL", true),
    lifted_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    lifted_by: userKey("SET NULL", true),
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "user_suspensions",
    modelName: "UserSuspension",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ fields: ["user_id", "lifted_at"] }, { fields: ["lifted_at", "until"] }],
  },
);
