import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { Reservation } from "../reservations/reservations.js";
import type { User } from "../public/users.js";

/** The side the reviewee was on: they gave the food, or they collected it. */
export type ReviewRole = "PROVIDER" | "RECEIVER";

// One review per side per completed reservation (unique reservation_id +
// reviewer_id). Ratings shown on the site count only visible reviews
// (hidden_at null) of the matching role.
export class Review extends Model {
  declare review_id: number;
  declare reservation_id: number;
  declare reviewer_id: number;
  declare reviewee_id: number;
  declare reviewee_role: ReviewRole;
  declare rating: number;
  declare tags: string[] | null;
  declare comment: string | null;
  declare created_at: Date;
  /** Last edit by the reviewer (allowed for 7 days) */
  declare updated_at: Date | null;
  /** Set when an admin hides it after a report */
  declare hidden_at: Date | null;
  declare hidden_by: number | null;

  declare reservation?: Reservation;
  declare reviewer?: User;
  declare reviewee?: User;
}

Review.init(
  {
    review_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    reservation_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "reservations",
        key: "reservation_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    reviewer_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    reviewee_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    reviewee_role: {
      type: DataTypes.STRING(10),
      allowNull: false,
      validate: { isIn: [["PROVIDER", "RECEIVER"]] },
    },
    rating: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: {
        min: 1,
        max: 5,
      },
    },
    tags: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    comment: {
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
      allowNull: true,
    },
    hidden_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    hidden_by: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "users", key: "user_id" },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
  },
  {
    sequelize,
    tableName: "reviews",
    modelName: "Review",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [
      { unique: true, fields: ["reservation_id", "reviewer_id"] },
      { fields: ["reviewee_id", "reviewee_role"] },
    ],
  },
);
