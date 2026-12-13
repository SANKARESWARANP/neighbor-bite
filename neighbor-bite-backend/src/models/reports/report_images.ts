import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { Report } from "./reports.js";

export class ReportImage extends Model {
  declare report_image_id: number;
  declare report_id: number;
  declare image_url: string;
  declare created_at: Date;

  declare report?: Report;
}

ReportImage.init(
  {
    report_image_id: {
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
    image_url: {
      type: DataTypes.STRING(500),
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
    tableName: "report_images",
    modelName: "ReportImage",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  },
);
