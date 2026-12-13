import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { AiConversation } from "./ai_conversations.js";

export type AiMessageRole = "USER" | "ASSISTANT";

export class AiMessage extends Model {
  declare ai_message_id: number;
  declare conversation_id: number;
  declare role: AiMessageRole;
  declare content: string;
  declare created_at: Date;

  declare conversation?: AiConversation;
}

AiMessage.init(
  {
    ai_message_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    conversation_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "ai_conversations",
        key: "ai_conversation_id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    role: {
      type: DataTypes.STRING(20),
      allowNull: false,
      validate: {
        isIn: [["USER", "ASSISTANT"]],
      },
    },
    content: {
      type: DataTypes.TEXT,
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
    tableName: "ai_messages",
    modelName: "AiMessage",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: false,
  },
);
