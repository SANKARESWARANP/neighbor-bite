import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "./users.js";

export class Address extends Model {
  declare address_id: number;
  declare user_id: number;
  declare label: string | null;
  declare address_line: string;
  declare city: string | null;
  declare latitude: string | number | null;
  declare longitude: string | number | null;
  declare is_default: boolean;
  declare created_at: Date;
  declare updated_at: Date;

  declare user?: User;
}

Address.init(
  {
    address_id: {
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
    label: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    address_line: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    city: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    latitude: {
      type: DataTypes.DECIMAL(10, 7),
      allowNull: true,
    },
    longitude: {
      type: DataTypes.DECIMAL(10, 7),
      allowNull: true,
    },
    is_default: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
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
    tableName: "addresses",
    modelName: "Address",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
);
