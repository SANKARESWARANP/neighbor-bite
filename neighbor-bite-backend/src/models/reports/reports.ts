import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { FoodPost } from "../food/food_posts.js";
import type { Reservation } from "../reservations/reservations.js";
import type { User } from "../public/users.js";
import type { ReportEvent } from "./report_events.js";
import type { ReportImage } from "./report_images.js";

export class Report extends Model {
  declare report_id: number;
  declare reporter_id: number;
  declare food_post_id: number | null;
  declare reservation_id: number | null;
  declare category: string;
  declare description: string;
  declare priority: string;
  declare status: string;
  declare assigned_admin_id: number | null;
  declare resolved_at: Date | null;
  declare created_at: Date;
  declare updated_at: Date;

  declare reporter?: User;
  declare food_post?: FoodPost | null;
  declare reservation?: Reservation | null;
  declare assigned_admin?: User | null;
  declare images?: ReportImage[];
  declare events?: ReportEvent[];
}

Report.init(
  {
    report_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    reporter_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    food_post_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "food_posts",
        key: "food_post_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    reservation_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "reservations",
        key: "reservation_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    category: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    priority: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "NORMAL",
    },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "OPEN",
    },
    assigned_admin_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    resolved_at: {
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
    tableName: "reports",
    modelName: "Report",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
);
