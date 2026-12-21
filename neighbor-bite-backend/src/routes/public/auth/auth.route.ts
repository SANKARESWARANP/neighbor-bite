import { Router } from "express";
import {
  forgotPassword,
  login,
  logout,
  refresh,
  Register,
  resendVerification,
  resetPassword,
  verifyEmail,
} from "../../../controllers/public/auth/auth.controller";
import { authLimiter, emailLimiter } from "../../../middleware/rate_limiter";

const authRoutes = Router();

authRoutes.post("/register", authLimiter, Register);
authRoutes.post("/login", authLimiter, login);
authRoutes.post("/refresh", refresh);
authRoutes.post("/logout", logout);
authRoutes.post("/forgot-password", emailLimiter, forgotPassword);
authRoutes.post("/reset-password", authLimiter, resetPassword);
authRoutes.post("/verify", authLimiter, verifyEmail);
authRoutes.post("/verify/resend", emailLimiter, resendVerification);

export default authRoutes