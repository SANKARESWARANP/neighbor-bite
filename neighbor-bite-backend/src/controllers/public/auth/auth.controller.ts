import type { Request, Response } from "express";
import { ValidationError } from "sequelize";
import {
  loginUser,
  registerUser,
  requestPasswordReset,
  resetUserPassword,
} from "../../../services/public/auth/auth.service";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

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

    if (
      password.length < MIN_PASSWORD_LENGTH ||
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        message: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
      });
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

    const user = await registerUser({
      email: trimmedEmail,
      password,
      display_name: trimmedDisplayName,
      phone: normalizedPhone,
    });

    if (!user) {
      return res.status(409).json({ message: "User already exists" });
    }

    return res.status(201).json({
      message: "Registration successful",
      data: user,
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

    const result = await loginUser(email, password);

    if (result.status === "INVALID_CREDENTIALS") {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    if (result.status === "SUSPENDED") {
      return res.status(403).json({ message: "Your account has been suspended" });
    }

    return res.status(200).json({
      message: "Login successful",
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (error) {
    console.error("login failed:", error);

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

    if (
      newPassword.length < MIN_PASSWORD_LENGTH ||
      newPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        message: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
      });
    }

    const result = await resetUserPassword(email, code, newPassword);

    if (result.status === "INVALID_CODE") {
      return res.status(400).json({
        message: "Invalid or expired reset code",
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