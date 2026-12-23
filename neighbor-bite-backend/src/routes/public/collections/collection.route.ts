import { Router } from "express";
import { listPending, verify } from "../../../controllers/public/collections/collection.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";
import { verifyLimiter } from "../../../middleware/rate_limiter";

// The provider's side of a pickup.
const collectionRoutes = Router();

collectionRoutes.use(AuthRequest);
collectionRoutes.get("/pending", listPending);
collectionRoutes.post("/verify", verifyLimiter, verify);

export default collectionRoutes;
