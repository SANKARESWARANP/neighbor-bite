import { DataTypes, Model } from "sequelize";
import { sequelize } from "../../config/db/database.js";

export class AreaDailyStat extends Model {
  declare stat_date: string;
  declare area_code: string;
  declare food_posts_count: number;
  declare reservations_count: number;
  declare collected_quantity: number;
}

AreaDailyStat.init(
  {
    stat_date: {
      type: DataTypes.DATEONLY,
      primaryKey: true,
      allowNull: false,
    },
    area_code: {
      type: DataTypes.STRING(50),
      primaryKey: true,
      allowNull: false,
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
    tableName: "area_daily_stats",
    modelName: "AreaDailyStat",
    timestamps: false,
  },
);
