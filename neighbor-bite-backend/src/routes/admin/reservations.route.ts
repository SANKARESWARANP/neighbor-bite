import { Router } from "express";
import {
  cancelReservationForAdmin,
  exportReservationsForAdmin,
  getReservationForAdmin,
  listReservationsForAdmin,
} from "../../controllers/admin/reservations.controller";
import { AdminRequest } from "../../middleware/auth_middleware";

const adminReservationRoutes = Router();

// Every route here is for admins only.
adminReservationRoutes.use(AdminRequest);

adminReservationRoutes.get("/", listReservationsForAdmin);
// Before /:id, or "export" would be read as an id.
adminReservationRoutes.get("/export", exportReservationsForAdmin);
adminReservationRoutes.get("/:id", getReservationForAdmin);
adminReservationRoutes.post("/:id/cancel", cancelReservationForAdmin);

export default adminReservationRoutes;
