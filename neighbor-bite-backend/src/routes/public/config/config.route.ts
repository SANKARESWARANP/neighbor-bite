import { Router } from "express";
import { getConfig } from "../../../controllers/public/config/config.controller";

const configRoutes = Router();

configRoutes.get("/", getConfig);

export default configRoutes;
