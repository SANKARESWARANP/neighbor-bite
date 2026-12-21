import { Router } from "express";
import { getFoodCategories } from "../../controllers/food_management/categories/food_categories.controller";
import { postFood } from "../../controllers/food_management/post_food/post_food.controller";
import { AuthRequest } from "../../middleware/auth_middleware";
import { uploadFoodImages } from "../../middleware/upload_middleware";

const foodRouter = Router();

foodRouter.get("/categories", getFoodCategories);
foodRouter.post("/post", AuthRequest, uploadFoodImages, postFood);

export default foodRouter;
