import { Router } from "express";
import { postFood } from "../../controllers/food_management/post_food/post_food.controller";
import { AuthRequest } from "../../middleware/auth_middleware";
import { uploadFoodImages } from "../../middleware/upload_middleware";

const foodRouter = Router();

foodRouter.post("/post", AuthRequest, uploadFoodImages, postFood);

export default foodRouter;
