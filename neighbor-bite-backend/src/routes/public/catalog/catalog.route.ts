import { Router } from "express";
import { getAllergens, getCategories } from "../../../controllers/public/catalog/catalog.controller";

export const categoryRoutes = Router();
categoryRoutes.get("/", getCategories);

export const allergenRoutes = Router();
allergenRoutes.get("/", getAllergens);
