import { Router } from "express";
import { createFood, getFood, listFoods } from "../../../controllers/public/food/food.controller";
import { createReservation } from "../../../controllers/public/reservations/reservation.controller";
import { AuthRequest, OptionalAuth } from "../../../middleware/auth_middleware";
import { foodImagesUpload } from "../../../middleware/upload";

const foodRoutes = Router();

foodRoutes.get("/", OptionalAuth, listFoods);
foodRoutes.post("/", AuthRequest, foodImagesUpload, createFood);
foodRoutes.get("/:id", OptionalAuth, getFood);
foodRoutes.post("/:id/reservations", AuthRequest, createReservation);

export default foodRoutes;
