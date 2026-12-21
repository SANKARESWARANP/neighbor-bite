import { Router } from "express";
import { createFood, getFood } from "../../../controllers/public/food/food.controller";
import { AuthRequest, OptionalAuth } from "../../../middleware/auth_middleware";
import { foodImagesUpload } from "../../../middleware/upload";

const foodRoutes = Router();

foodRoutes.post("/", AuthRequest, foodImagesUpload, createFood);
foodRoutes.get("/:id", OptionalAuth, getFood);

export default foodRoutes;
