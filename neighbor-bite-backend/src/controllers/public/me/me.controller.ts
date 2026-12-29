import type { Response } from "express";
import { ForeignKeyConstraintError } from "sequelize";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import { deleteAvatar, saveAvatar } from "../../../middleware/upload";
import {
  changeUserPassword,
  PASSWORD_HISTORY_COUNT,
} from "../../../services/public/auth/auth.service";
import { env } from "../../../config/env";
import { checkPasswordPolicy } from "../../../services/public/auth/password_policy";
import {
  deactivateAccount,
  deleteAccount,
  requestDeletionCode,
} from "../../../services/public/me/account_closure.service";
import {
  createAddress,
  setAvatar,
  deleteAddress,
  getNotificationSettings,
  listSessions,
  revokeOtherSessions,
  revokeSession,
  saveNotificationSettings,
  getPreferences,
  getProfile,
  listAddresses,
  savePreferences,
  updateAddress,
  updateProfile,
  type AddressInput,
  type ProfileUpdate,
} from "../../../services/public/me/me.service";

const PROFILE_TEXT_LIMITS = {
  display_name: 150,
  full_name: 150,
  about: 500,
  avatar_url: 500,
  phone: 30,
} as const;

function cleanText(value: unknown, max: number): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || value.trim().length > max) return undefined;
  return value.trim() || null;
}

function isNumberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && value >= min && value <= max;
}

function parseAddress(body: Record<string, unknown>, isCreate: boolean) {
  const { label, address_line, city, latitude, longitude, is_default } = body;
  const input: AddressInput = {};

  if (isCreate || address_line !== undefined) {
    if (typeof address_line !== "string" || !address_line.trim() || address_line.length > 500) {
      return { error: "address_line is required and must be at most 500 characters" };
    }
    input.address_line = address_line.trim();
  }

  if (label !== undefined) {
    const value = cleanText(label, 100);
    if (value === undefined) return { error: "label must be at most 100 characters" };
    input.label = value;
  }

  if (city !== undefined) {
    const value = cleanText(city, 100);
    if (value === undefined) return { error: "city must be at most 100 characters" };
    input.city = value;
  }

  if (latitude !== undefined) {
    if (latitude !== null && !isNumberBetween(latitude, -90, 90)) {
      return { error: "latitude must be a number between -90 and 90" };
    }
    input.latitude = latitude;
  }

  if (longitude !== undefined) {
    if (longitude !== null && !isNumberBetween(longitude, -180, 180)) {
      return { error: "longitude must be a number between -180 and 180" };
    }
    input.longitude = longitude;
  }

  if (is_default !== undefined) {
    if (typeof is_default !== "boolean") return { error: "is_default must be true or false" };
    input.is_default = is_default;
  }

  return { input };
}

function serverError(res: Response, name: string, error: unknown) {
  console.error(`${name} failed:`, error);
  return res.status(500).json({ message: "Internal server error" });
}

export const getMe = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await getProfile(req.user!.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ data: user });
  } catch (error) {
    return serverError(res, "getMe", error);
  }
};

export const updateMe = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    const changes: ProfileUpdate = {};

    for (const [field, max] of Object.entries(PROFILE_TEXT_LIMITS)) {
      if (body[field] === undefined) continue;

      const value = cleanText(body[field], max);
      if (value === undefined) {
        return res.status(400).json({ message: `${field} must be text of at most ${max} characters` });
      }
      changes[field as keyof ProfileUpdate] = value;
    }

    if (Object.keys(changes).length === 0) {
      return res.status(400).json({ message: "Nothing to update" });
    }

    if (changes.display_name === null) {
      return res.status(400).json({ message: "display_name cannot be empty" });
    }

    if (changes.avatar_url && !/^https?:\/\//i.test(changes.avatar_url)) {
      return res.status(400).json({ message: "avatar_url must be an http or https URL" });
    }

    const result = await updateProfile(req.user!.id, changes);

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({ message: "User not found" });
    }

    if (result.status === "PHONE_TAKEN") {
      return res.status(409).json({ message: "This phone number is already in use" });
    }

    return res.status(200).json({ message: "Profile updated", data: result.user });
  } catch (error) {
    return serverError(res, "updateMe", error);
  }
};

export const uploadMyAvatar = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Choose a photo to upload in the "avatar" field' });
  }

  let avatarUrl: string | undefined;
  try {
    avatarUrl = await saveAvatar(req.file);

    const user = await setAvatar(req.user!.id, avatarUrl);
    if (!user) {
      await deleteAvatar(avatarUrl);
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ message: "Photo updated", data: user });
  } catch (error) {
    if (error instanceof AppError) {
      return res.status(error.status).json({ message: error.message });
    }
    await deleteAvatar(avatarUrl);
    return serverError(res, "uploadMyAvatar", error);
  }
};

export const getMyAddresses = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const addresses = await listAddresses(req.user!.id);
    return res.status(200).json({ data: addresses });
  } catch (error) {
    return serverError(res, "getMyAddresses", error);
  }
};

export const addMyAddress = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { input, error } = parseAddress(req.body ?? {}, true);
    if (error) {
      return res.status(400).json({ message: error });
    }

    const result = await createAddress(req.user!.id, input!);

    if (result.status === "LIMIT_REACHED") {
      return res.status(400).json({ message: "You can save at most 10 addresses" });
    }

    return res.status(201).json({ message: "Address added", data: result.address });
  } catch (error) {
    return serverError(res, "addMyAddress", error);
  }
};

export const updateMyAddress = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const addressId = Number(req.params.id);
    if (!Number.isInteger(addressId) || addressId < 1) {
      return res.status(404).json({ message: "Address not found" });
    }

    const { input, error } = parseAddress(req.body ?? {}, false);
    if (error) {
      return res.status(400).json({ message: error });
    }

    if (Object.keys(input!).length === 0) {
      return res.status(400).json({ message: "Nothing to update" });
    }

    const address = await updateAddress(req.user!.id, addressId, input!);
    if (!address) {
      return res.status(404).json({ message: "Address not found" });
    }

    return res.status(200).json({ message: "Address updated", data: address });
  } catch (error) {
    return serverError(res, "updateMyAddress", error);
  }
};

export const deleteMyAddress = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const addressId = Number(req.params.id);
    if (!Number.isInteger(addressId) || addressId < 1) {
      return res.status(404).json({ message: "Address not found" });
    }

    const deleted = await deleteAddress(req.user!.id, addressId);
    if (!deleted) {
      return res.status(404).json({ message: "Address not found" });
    }

    return res.status(200).json({ message: "Address deleted" });
  } catch (error) {
    if (error instanceof ForeignKeyConstraintError) {
      return res.status(409).json({ message: "This address is used by one of your food posts, so it can't be removed" });
    }
    return serverError(res, "deleteMyAddress", error);
  }
};

export const getMyPreferences = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const preferences = await getPreferences(req.user!.id);
    return res.status(200).json({ data: preferences });
  } catch (error) {
    return serverError(res, "getMyPreferences", error);
  }
};

export const updateMyPreferences = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { is_vegetarian = null, search_radius_km = null } = req.body ?? {};

    if (is_vegetarian !== null && typeof is_vegetarian !== "boolean") {
      return res.status(400).json({ message: "is_vegetarian must be true, false or null" });
    }

    if (search_radius_km !== null && !isNumberBetween(search_radius_km, 1, 50)) {
      return res.status(400).json({ message: "search_radius_km must be a number between 1 and 50" });
    }

    const preferences = await savePreferences(req.user!.id, { is_vegetarian, search_radius_km });

    return res.status(200).json({ message: "Preferences saved", data: preferences });
  } catch (error) {
    return serverError(res, "updateMyPreferences", error);
  }
};

// ----- Password -----

export const changeMyPassword = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { current_password, new_password } = req.body ?? {};

    if (typeof current_password !== "string" || !current_password || typeof new_password !== "string") {
      return res.status(400).json({ message: "current_password and new_password are required" });
    }

    const policyError = checkPasswordPolicy(new_password);
    if (policyError) {
      return res.status(400).json({ message: policyError });
    }

    const result = await changeUserPassword(
      req.user!.id,
      current_password,
      new_password,
      req.user!.sessionId,
      req.ip ?? null,
    );

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({ message: "User not found" });
    }
    if (result.status === "WRONG_PASSWORD") {
      return res.status(400).json({ message: "Your current password is incorrect", code: "WRONG_PASSWORD" });
    }
    if (result.status === "PASSWORD_REUSED") {
      return res.status(400).json({
        message: `Choose a password you haven't used in your last ${PASSWORD_HISTORY_COUNT} passwords`,
        code: "PASSWORD_REUSED",
      });
    }

    return res.status(200).json({ message: "Password changed. Your other sessions were logged out." });
  } catch (error) {
    return serverError(res, "changeMyPassword", error);
  }
};

// ----- Notification preferences -----

const NOTIFICATION_KEYS = ["email_enabled", "reservation_updates", "pickup_reminders"] as const;

export const getMyNotificationPreferences = async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.status(200).json({ data: await getNotificationSettings(req.user!.id) });
  } catch (error) {
    return serverError(res, "getMyNotificationPreferences", error);
  }
};

export const updateMyNotificationPreferences = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    for (const key of NOTIFICATION_KEYS) {
      if (typeof body[key] !== "boolean") {
        return res.status(400).json({ message: `${key} must be true or false` });
      }
    }

    const settings = await saveNotificationSettings(req.user!.id, {
      email_enabled: body.email_enabled,
      reservation_updates: body.reservation_updates,
      pickup_reminders: body.pickup_reminders,
    });

    return res.status(200).json({ message: "Notification preferences saved", data: settings });
  } catch (error) {
    return serverError(res, "updateMyNotificationPreferences", error);
  }
};

// ----- Sessions -----

export const getMySessions = async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.status(200).json({ data: await listSessions(req.user!.id, req.user!.sessionId) });
  } catch (error) {
    return serverError(res, "getMySessions", error);
  }
};

export const deleteMySession = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId < 1) {
      return res.status(404).json({ message: "Session not found" });
    }
    if (sessionId === req.user!.sessionId) {
      return res.status(400).json({ message: "Use Log out to end the session on this device" });
    }

    if (!(await revokeSession(req.user!.id, sessionId))) {
      return res.status(404).json({ message: "Session not found" });
    }
    return res.status(200).json({ message: "Session logged out" });
  } catch (error) {
    return serverError(res, "deleteMySession", error);
  }
};

export const logoutMyOtherSessions = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const currentSessionId = req.user!.sessionId;
    if (!currentSessionId) {
      // Access tokens from before session ids existed; a refresh fixes it.
      return res.status(401).json({ message: "Please refresh your session and try again" });
    }

    const count = await revokeOtherSessions(req.user!.id, currentSessionId);
    return res.status(200).json({ message: `Logged out ${count} other session${count === 1 ? "" : "s"}`, data: { count } });
  } catch (error) {
    return serverError(res, "logoutMyOtherSessions", error);
  }
};

// ----- Deactivate and delete account -----

type ClosureCheckFailure =
  | { status: "NOT_FOUND" }
  | { status: "IS_ADMIN" }
  | { status: "WRONG_PASSWORD" }
  | { status: "HAS_OPEN_ITEMS"; posts: number; reservations: number };

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Sends the response for a failed check. action: "deleting" or "deactivating". */
function sendClosureFailure(res: Response, result: ClosureCheckFailure, action: string) {
  switch (result.status) {
    case "NOT_FOUND":
      return res.status(404).json({ message: "User not found" });
    case "IS_ADMIN":
      return res.status(403).json({
        message: `Admin accounts can't be closed here. Ask another admin to remove your access.`,
        code: "ADMIN_ACCOUNT",
      });
    case "WRONG_PASSWORD":
      return res.status(400).json({ message: "Your password is incorrect", code: "WRONG_PASSWORD" });
    case "HAS_OPEN_ITEMS": {
      const parts = [
        result.posts > 0 ? plural(result.posts, "active food post") : null,
        result.reservations > 0 ? plural(result.reservations, "active reservation") : null,
      ].filter(Boolean);
      return res.status(409).json({
        message: `You have ${parts.join(" and ")}. Cancel or finish them before ${action} your account.`,
        code: "HAS_OPEN_ITEMS",
        posts: result.posts,
        reservations: result.reservations,
      });
    }
  }
}

export const requestAccountDeletionCode = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { password } = req.body ?? {};
    if (typeof password !== "string" || !password) {
      return res.status(400).json({ message: "password is required" });
    }

    const result = await requestDeletionCode(req.user!.id, password);
    if (result.status !== "OK") {
      return sendClosureFailure(res, result, "deleting");
    }

    return res.status(200).json({
      message: `We sent a code to ${result.email}`,
      data: { email: result.email, expires_at: result.expiresAt },
    });
  } catch (error) {
    return serverError(res, "requestAccountDeletionCode", error);
  }
};

export const deleteMyAccount = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { password, code } = req.body ?? {};
    if (typeof password !== "string" || !password || typeof code !== "string" || !code.trim()) {
      return res.status(400).json({ message: "password and code are required" });
    }

    const result = await deleteAccount(req.user!.id, password, code, req.ip ?? null);
    if (result.status === "INVALID_CODE") {
      return res.status(400).json({ message: "Invalid or expired code", code: "INVALID_CODE" });
    }
    if (result.status !== "OK") {
      return sendClosureFailure(res, result, "deleting");
    }

    // The refresh token is already deleted; remove the cookie too.
    res.clearCookie("refresh_token", {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "strict",
      path: "/api/auth",
    });
    return res.status(200).json({ message: "Your account was deleted" });
  } catch (error) {
    return serverError(res, "deleteMyAccount", error);
  }
};

export const deactivateMyAccount = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { password } = req.body ?? {};
    if (typeof password !== "string" || !password) {
      return res.status(400).json({ message: "password is required" });
    }

    const result = await deactivateAccount(req.user!.id, password, req.ip ?? null);
    if (result.status !== "OK") {
      return sendClosureFailure(res, result, "deactivating");
    }

    // Every refresh token is already deleted; remove the cookie too.
    res.clearCookie("refresh_token", {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "strict",
      path: "/api/auth",
    });
    return res.status(200).json({ message: "Your account is deactivated. Log in any time to reactivate it." });
  } catch (error) {
    return serverError(res, "deactivateMyAccount", error);
  }
};
