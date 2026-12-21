import { Router } from "express";
import {
  addMyAddress,
  deleteMyAddress,
  getMe,
  getMyAddresses,
  getMyPreferences,
  updateMe,
  updateMyAddress,
  updateMyPreferences,
} from "../../../controllers/public/me/me.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";

const meRoutes = Router();

meRoutes.use(AuthRequest);

meRoutes.get("/", getMe);
meRoutes.patch("/", updateMe);

meRoutes.get("/addresses", getMyAddresses);
meRoutes.post("/addresses", addMyAddress);
meRoutes.patch("/addresses/:id", updateMyAddress);
meRoutes.delete("/addresses/:id", deleteMyAddress);

meRoutes.get("/preferences", getMyPreferences);
meRoutes.put("/preferences", updateMyPreferences);

export default meRoutes;
