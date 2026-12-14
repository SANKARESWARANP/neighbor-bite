import { Router } from "express";
import {
  forgotPassword,
  login,
  Register,
  resetPassword,
} from "../../../controllers/public/auth/auth.controller";

const authRouter = Router();

authRouter.post("/register", Register);
authRouter.post("/login", login);
authRouter.post("/forgot-password", forgotPassword);
authRouter.post("/reset-password", resetPassword);

export default authRouter