import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { Reservation } from "../reservations/reservations.js";
import type { User } from "../public/users.js";

export class Review extends Model {
  declare review_id: number;
  declare reservation_id: number;
  declare reviewer_id: number;
  declare reviewee_id: number;
  declare rating: number;
  declare comment: string | null;
  declare created_at: Date;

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
    rating: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: {
        min: 1,
        max: 5,
      },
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
  },
  {
    sequelize,
    tableName: "reviews",
    modelName: "Review",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
    indexes: [{ unique: true, fields: ["reservation_id", "reviewer_id"] }],
  },
);
