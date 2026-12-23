import { Router } from "express";
import {
  addMyAddress,
  changeMyPassword,
  deactivateMyAccount,
  deleteMyAccount,
  deleteMyAddress,
  deleteMySession,
  getMe,
  getMyAddresses,
  getMyNotificationPreferences,
  getMyPreferences,
  getMySessions,
  logoutMyOtherSessions,
  requestAccountDeletionCode,
  updateMyNotificationPreferences,
  uploadMyAvatar,
  updateMe,
  updateMyAddress,
  updateMyPreferences,
} from "../../../controllers/public/me/me.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";
import { avatarUpload } from "../../../middleware/upload";
import { authLimiter, userEmailLimiter } from "../../../middleware/rate_limiter";

const meRoutes = Router();

meRoutes.use(AuthRequest);

meRoutes.get("/", getMe);
meRoutes.patch("/", updateMe);

// Deactivate (password only), or delete: email a code, then delete with password + code.
meRoutes.post("/delete-account/code", authLimiter, userEmailLimiter, requestAccountDeletionCode);
meRoutes.delete("/", authLimiter, deleteMyAccount);
meRoutes.post("/deactivate", authLimiter, deactivateMyAccount);
meRoutes.post("/avatar", avatarUpload, uploadMyAvatar);

meRoutes.get("/addresses", getMyAddresses);
meRoutes.post("/addresses", addMyAddress);
meRoutes.patch("/addresses/:id", updateMyAddress);
meRoutes.delete("/addresses/:id", deleteMyAddress);

meRoutes.get("/preferences", getMyPreferences);
meRoutes.put("/preferences", updateMyPreferences);

// authLimiter: the current password is checked, so limit guessing.
meRoutes.post("/password", authLimiter, changeMyPassword);

meRoutes.get("/notification-preferences", getMyNotificationPreferences);
meRoutes.put("/notification-preferences", updateMyNotificationPreferences);

meRoutes.get("/sessions", getMySessions);
meRoutes.post("/sessions/logout-others", logoutMyOtherSessions);
meRoutes.delete("/sessions/:id", deleteMySession);

export default meRoutes;
