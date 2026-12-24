import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { FoodPost } from "../food/food_posts.js";
import type { Reservation } from "../reservations/reservations.js";
import type { User } from "../public/users.js";
import type { Review } from "../reviews/reviews.js";
import type { ReportEvent } from "./report_events.js";
import type { ReportImage } from "./report_images.js";

export type ReportTarget = "FOOD" | "USER" | "REVIEW";
export type ReportStatus = "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "DISMISSED";
export type ReportPriority = "URGENT" | "HIGH" | "NORMAL";

// target_type says what is reported:
//   FOOD   food_post_id (and reservation_id when the reporter collected it)
//   USER   reported_user_id (and reservation_id: the pickup it happened on)
//   REVIEW review_id (reported_user_id is the review's author)
// category is the reason code, description the reporter's statement.
export class Report extends Model {
  declare report_id: number;
  declare reporter_id: number;
  declare target_type: ReportTarget;
  declare food_post_id: number | null;
  declare reservation_id: number | null;
  declare reported_user_id: number | null;
  declare review_id: number | null;
  declare category: string;
  declare description: string;
  /** The reporter says someone became unwell after eating it */
  declare illness: boolean;
  /** The listing was hidden automatically when this was filed */
  declare auto_hidden: boolean;
  declare priority: ReportPriority;
  declare status: ReportStatus;
  declare assigned_admin_id: number | null;
  declare resolved_at: Date | null;
  /** What the admin did: DISMISSED, WARNED, LISTING_REMOVED, SUSPENDED, REVIEW_HIDDEN, NO_ACTION */
  declare resolution: string | null;
  /** Internal */
  declare resolution_note: string | null;
  declare created_at: Date;
  declare updated_at: Date;

  declare reporter?: User;
  declare food_post?: FoodPost | null;
  declare reservation?: Reservation | null;
  declare reported_user?: User | null;
  declare review?: Review | null;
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
    target_type: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: "FOOD",
      validate: { isIn: [["FOOD", "USER", "REVIEW"]] },
    },
    reported_user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "users", key: "user_id" },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    review_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "reviews", key: "review_id" },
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
    illness: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    auto_hidden: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    priority: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "NORMAL",
      validate: { isIn: [["URGENT", "HIGH", "NORMAL"]] },
    },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "OPEN",
      validate: { isIn: [["OPEN", "UNDER_REVIEW", "RESOLVED", "DISMISSED"]] },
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
    resolution: {
      type: DataTypes.STRING(30),
      allowNull: true,
    },
    resolution_note: {
      type: DataTypes.TEXT,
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
