import { Router } from "express";
import {
  cancelMyReservation,
  getOne,
  listMine,
  newPickupCode,
} from "../../../controllers/public/reservations/reservation.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";

const reservationRoutes = Router();

reservationRoutes.use(AuthRequest);
// "/mine" must come before "/:id".
reservationRoutes.get("/mine", listMine);
reservationRoutes.get("/:id", getOne);
reservationRoutes.post("/:id/pickup-code", newPickupCode);
reservationRoutes.post("/:id/cancel", cancelMyReservation);

export default reservationRoutes;
