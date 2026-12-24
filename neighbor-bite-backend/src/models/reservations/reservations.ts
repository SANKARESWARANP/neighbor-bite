import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { FoodPost } from "../food/food_posts.js";
import type { Notification } from "../notifications/notifications.js";
import type { Report } from "../reports/reports.js";
import type { Review } from "../reviews/reviews.js";
import type { User } from "../public/users.js";

export type ReservationStatus =
  | "ACTIVE"
  | "COMPLETED"
  | "EXPIRED"
  | "CANCELLED_BY_RECEIVER"
  | "CANCELLED_BY_PROVIDER"
  | "CANCELLED_BY_POST"
  // An admin suspended the receiver (or removed the reservation).
  | "CANCELLED_BY_ADMIN";

export type VerifiedMethod = "OTP" | "QR";

export class Reservation extends Model {
  declare reservation_id: number;
  declare food_post_id: number;
  declare receiver_id: number;
  declare quantity: number;
  declare status: ReservationStatus;
  declare otp_hash: string | null;
  declare qr_nonce_hash: string | null;
  declare credential_used_at: Date | null;
  declare verified_method: VerifiedMethod | null;
  declare verified_at: Date | null;
  declare expires_at: Date;
  declare created_at: Date;
  declare updated_at: Date;

  declare food_post?: FoodPost;
  declare receiver?: User;
  declare notifications?: Notification[];
  declare reviews?: Review[];
  declare reports?: Report[];
}

Reservation.init(
  {
    reservation_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    food_post_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "food_posts",
        key: "food_post_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    receiver_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: "ACTIVE",
      validate: {
        isIn: [
          [
            "ACTIVE",
            "COMPLETED",
            "EXPIRED",
            "CANCELLED_BY_RECEIVER",
            "CANCELLED_BY_PROVIDER",
            "CANCELLED_BY_POST",
            "CANCELLED_BY_ADMIN",
          ],
        ],
      },
    },
    otp_hash: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    qr_nonce_hash: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    credential_used_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    verified_method: {
      type: DataTypes.STRING(10),
      allowNull: true,
      validate: {
        isIn: [["OTP", "QR"]],
      },
    },
    verified_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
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
    tableName: "reservations",
    modelName: "Reservation",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    indexes: [
      { fields: ["food_post_id", "status"] },
      // The expiry job looks for active reservations past their deadline.
      { fields: ["status", "expires_at"] },
      { fields: ["receiver_id", "created_at"] },
    ],
  },
);
