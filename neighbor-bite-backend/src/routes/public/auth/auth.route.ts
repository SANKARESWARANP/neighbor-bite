import { Router } from "express";
import {
  forgotPassword,
  login,
  logout,
  refresh,
  Register,
  resetPassword,
} from "../../../controllers/public/auth/auth.controller";
import { BlockInMaintenance } from "../../../middleware/auth_middleware";
import { authLimiter, emailLimiter } from "../../../middleware/rate_limiter";

const authRoutes = Router();

authRoutes.post("/register", authLimiter, BlockInMaintenance, Register);
authRoutes.post("/login", authLimiter, login);
authRoutes.post("/refresh", refresh);
authRoutes.post("/logout", logout);
authRoutes.post("/forgot-password", emailLimiter, forgotPassword);
authRoutes.post("/reset-password", authLimiter, resetPassword);

export default authRoutes;
