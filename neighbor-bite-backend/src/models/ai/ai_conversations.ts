import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";
import type { User } from "../public/users.js";
import type { AiMessage } from "./ai_messages.js";

export class AiConversation extends Model {
  declare ai_conversation_id: number;
  declare user_id: number;
  declare title: string | null;
  declare created_at: Date;
  declare updated_at: Date;

  declare user?: User;
  declare messages?: AiMessage[];
}

AiConversation.init(
  {
    ai_conversation_id: {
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
    title: {
      type: DataTypes.STRING(255),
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
    tableName: "ai_conversations",
    modelName: "AiConversation",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
);
