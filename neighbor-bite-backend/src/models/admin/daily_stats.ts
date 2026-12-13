import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";

export class DailyStat extends Model {
  declare stat_date: string;
  declare users_count: number;
  declare food_posts_count: number;
  declare reservations_count: number;
  declare collected_quantity: number;
}

DailyStat.init(
  {
    stat_date: {
      type: DataTypes.DATEONLY,
      primaryKey: true,
      allowNull: false,
    },
    users_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    food_posts_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    reservations_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    collected_quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
  },
  {
    sequelize,
    tableName: "daily_stats",
    modelName: "DailyStat",
    timestamps: false,
  },
);
