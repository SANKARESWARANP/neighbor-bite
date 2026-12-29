import { Router } from "express";
import { cancelFood, createFood, getFood, getMyFood, listFoodMap, listFoods, listMyFoods, updateFood } from "../../../controllers/public/food/food.controller";
import { createReservation } from "../../../controllers/public/reservations/reservation.controller";
import { AuthRequest, OptionalAuth } from "../../../middleware/auth_middleware";
import { reserveLimiter } from "../../../middleware/rate_limiter";
import { foodImagesUpload } from "../../../middleware/upload";

const foodRoutes = Router();

foodRoutes.get("/", OptionalAuth, listFoods);
foodRoutes.post("/", AuthRequest, foodImagesUpload, createFood);
// "/map" and "/mine" must come before "/:id".
foodRoutes.get("/map", OptionalAuth, listFoodMap);
foodRoutes.get("/mine", AuthRequest, listMyFoods);
foodRoutes.get("/:id", OptionalAuth, getFood);
foodRoutes.patch("/:id", AuthRequest, foodImagesUpload, updateFood);
foodRoutes.get("/:id/manage", AuthRequest, getMyFood);
foodRoutes.post("/:id/cancel", AuthRequest, cancelFood);
foodRoutes.post("/:id/reservations", AuthRequest, reserveLimiter, createReservation);

export default foodRoutes;
