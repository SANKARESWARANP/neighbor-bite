import { Sequelize } from "sequelize";
import { env } from "../env";

export const sequelize = new Sequelize(
  env.db.name,
  env.db.user,
  env.db.password,
  {
    host: env.db.host,
    port: env.db.port,
    dialect: "mysql",
    dialectOptions: {
      allowPublicKeyRetrieval: true,
    },
    logging: false,
  }
);
