import crypto from "crypto";
import type { Request, Response } from "express";
import { ValidationError } from "sequelize";
import {
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  requestPasswordReset,
  resetUserPassword,
  PASSWORD_HISTORY_COUNT,
} from "../../../services/public/auth/auth.service";
import { env } from "../../../config/env";
import { suspensionSpan } from "../../../services/admin/users/suspension.service";
import { checkPasswordPolicy } from "../../../services/public/auth/password_policy";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "strict" as const,
  path: "/api/auth",
};

// Marks this browser, so a sign-in from one we haven't seen can be reported to
// the user. It stays after logging out, and it can't log anyone in.
const DEVICE_COOKIE_MS = 365 * 24 * 60 * 60 * 1000;

function readDevice(req: Request) {
  const saved: unknown = req.cookies?.device_id;
  const id = typeof saved === "string" && /^[\w-]{32}$/.test(saved) ? saved : crypto.randomBytes(24).toString("base64url");
  return { id, userAgent: req.get("user-agent") };
}

function setDeviceCookie(res: Response, id: string) {
  res.cookie("device_id", id, { ...cookieOptions, maxAge: DEVICE_COOKIE_MS });
}

export const Register = async (req: Request, res: Response) => {
  try {
    const { email, password, display_name, name, phone } = req.body ?? {};
    const rawDisplayName = display_name ?? name;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      typeof rawDisplayName !== "string" ||
      !email.trim() ||
      !password ||
      !rawDisplayName.trim()
    ) {
      return res.status(400).json({
        message: "Email, password, and display_name are required",
      });
    }

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail) || trimmedEmail.length > 255) {
      return res.status(400).json({
        message: "Invalid email address",
      });
    }

    const passwordError = checkPasswordPolicy(password);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const trimmedDisplayName = rawDisplayName.trim();
    if (trimmedDisplayName.length > 150) {
      return res.status(400).json({
        message: "display_name must be at most 150 characters",
      });
    }

    let normalizedPhone: string | null = null;
    if (phone !== undefined && phone !== null) {
      if (typeof phone !== "string") {
        return res.status(400).json({
          message: "Invalid phone number",
        });
      }
      const trimmedPhone = phone.trim();
      if (trimmedPhone.length > 30) {
        return res.status(400).json({
          message: "Phone number must be at most 30 characters",
        });
      }
      normalizedPhone = trimmedPhone || null;
    }

    const device = readDevice(req);
    const result = await registerUser(
      {
        email: trimmedEmail,
        password,
        display_name: trimmedDisplayName,
        phone: normalizedPhone,
      },
      device,
      req.ip ?? "unknown",
    );

    if (result.status === "ALREADY_EXISTS") {
      return res.status(409).json({
        message: "An account with these details already exists",
      });
    }

    // New accounts are logged in straight away (there is no verification step).
    res.cookie("refresh_token", result.refreshToken, {
      ...cookieOptions,
      expires: result.refreshTokenExpiresAt,
    });
    setDeviceCookie(res, device.id);

    return res.status(201).json({
      message: "Registration successful",
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (error) {
    console.error("Registration failed:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body ?? {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const device = readDevice(req);
    const result = await loginUser(email, password, device, req.ip ?? "unknown");

    if (result.status === "LOCKED") {
      const minutes = Math.ceil(result.retryAfterSeconds / 60);
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      return res.status(429).json({
        message: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}`,
        code: "LOGIN_LOCKED",
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }

    if (result.status === "INVALID_CREDENTIALS") {
      // Same message for an unknown email or a wrong password.
      return res.status(401).json({
        message: "Incorrect email or password",
        code: "INVALID_CREDENTIALS",
        attemptsLeft: result.attemptsLeft,
      });
    }

    if (result.status === "SUSPENDED") {
      return res.status(403).json({
        message: result.until
          ? `Your account is suspended ${suspensionSpan(result.until)}.`
          : "Your account has been suspended.",
        code: "ACCOUNT_SUSPENDED",
        suspended_until: result.until,
      });
    }

    res.cookie("refresh_token", result.refreshToken, {
      ...cookieOptions,
      expires: result.refreshTokenExpiresAt,
    });
    setDeviceCookie(res, device.id);

    return res.status(200).json({
      message: result.reactivated ? "Welcome back! Your account is active again." : "Login successful",
      data: {
        accessToken: result.accessToken,
        user: result.user,
        reactivated: result.reactivated,
      },
    });
  } catch (error) {
    console.error("login failed:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const refresh = async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.refresh_token;
    if (!token) {
      return res.status(401).json({ message: "Refresh token missing" });
    }

    const result = await refreshSession(token);

    if (result.status === "INVALID_TOKEN") {
      res.clearCookie("refresh_token", cookieOptions);
      return res.status(401).json({ message: "Invalid or expired refresh token" });
    }

    if (result.status === "SUSPENDED") {
      res.clearCookie("refresh_token", cookieOptions);
      return res.status(403).json({ message: "Your account has been suspended" });
    }

    res.cookie("refresh_token", result.refreshToken, {
      ...cookieOptions,
      expires: result.refreshTokenExpiresAt,
    });

    return res.status(200).json({
      message: "Token refreshed",
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (error) {
    console.error("refresh failed:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.refresh_token;
    if (token) {
      await logoutSession(token);
    }

    res.clearCookie("refresh_token", cookieOptions);

    return res.status(200).json({ message: "Logged out" });
  } catch (error) {
    console.error("logout failed:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body ?? {};

    if (
      typeof email !== "string" ||
      !email.trim() ||
      !EMAIL_REGEX.test(email.trim())
    ) {
      return res.status(400).json({
        message: "Valid email is required",
      });
    }

    await requestPasswordReset(email);

    return res.status(200).json({
      message:
        "If an account with that email exists, a password reset code has been sent",
    });
  } catch (error) {
    console.error("forgotPassword failed:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { email, code, new_password, password } = req.body ?? {};
    const newPassword = new_password ?? password;

    if (
      typeof email !== "string" ||
      typeof code !== "string" ||
      typeof newPassword !== "string" ||
      !email.trim() ||
      !EMAIL_REGEX.test(email.trim()) ||
      !code.trim()
    ) {
      return res.status(400).json({
        message: "Valid email, code, and new_password are required",
      });
    }

    const passwordError = checkPasswordPolicy(newPassword);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const result = await resetUserPassword(email, code, newPassword, req.ip ?? null);

    if (result.status === "INVALID_CODE") {
      return res.status(400).json({
        message: "Invalid or expired reset code",
        code: "INVALID_RESET_CODE",
      });
    }

    if (result.status === "PASSWORD_REUSED") {
      return res.status(400).json({
        message: `Choose a password you haven't used in your last ${PASSWORD_HISTORY_COUNT} passwords`,
        code: "PASSWORD_REUSED",
      });
    }

    return res.status(200).json({
      message: "Password reset successful",
    });
  } catch (error) {
    console.error("resetPassword failed:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};
