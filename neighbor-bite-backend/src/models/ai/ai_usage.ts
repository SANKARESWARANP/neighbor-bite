import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "../public/users.js";

export type AiFeature = "RECOGNIZE" | "DESCRIBE" | "RECOMMEND" | "ASSISTANT";

export class AiUsage extends Model {
  declare ai_usage_id: number;
  declare user_id: number | null;
  declare feature: AiFeature;
  declare provider: string | null;
  declare model: string | null;
  declare input_tokens: number | null;
  declare output_tokens: number | null;
  declare estimated_cost: string | number | null;
  declare created_at: Date;

  declare user?: User | null;
}

AiUsage.init(
  {
    ai_usage_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "user_id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    feature: {
      type: DataTypes.STRING(30),
      allowNull: false,
      validate: {
        isIn: [["RECOGNIZE", "DESCRIBE", "RECOMMEND", "ASSISTANT"]],
      },
    },
    provider: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    model: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    input_tokens: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    output_tokens: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    estimated_cost: {
      type: DataTypes.DECIMAL(12, 6),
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
    tableName: "ai_usage",
    modelName: "AiUsage",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  },
);
