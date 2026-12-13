import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "../public/users.js";
import type { Report } from "./reports.js";

export class ReportEvent extends Model {
  declare report_event_id: number;
  declare report_id: number;
  declare actor_user_id: number | null;
  declare event_type: string;
  declare note: string | null;
  declare created_at: Date;

  declare report?: Report;
  declare actor?: User | null;
}

ReportEvent.init(
  {
    report_event_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    report_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "reports",
        key: "report_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    actor_user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    event_type: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    note: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: "report_events",
    modelName: "ReportEvent",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  },
);
