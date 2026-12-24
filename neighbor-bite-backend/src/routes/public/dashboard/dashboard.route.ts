import { Router } from "express";
import { getSummary } from "../../../controllers/public/dashboard/dashboard.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";

const dashboardRoutes = Router();

dashboardRoutes.get("/summary", AuthRequest, getSummary);

export default dashboardRoutes;
