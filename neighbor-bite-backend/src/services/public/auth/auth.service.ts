import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Op, UniqueConstraintError } from "sequelize";
import {
  RefreshToken,
  sequelize,
  User,
  VerificationCode,
} from "../../../models";
import { sendMail } from "../../../config/mail/mail.config";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface RegisterUserInput {
  email: string;
  password: string;
  display_name: string;
  phone?: string | null;
}

export async function registerUser(input: RegisterUserInput) {
  const email = input.email.trim().toLowerCase();
  const display_name = input.display_name.trim();
  const phone = input.phone?.trim() || null;

  const existingUser = await User.findOne({
    where: phone ? { [Op.or]: [{ email }, { phone }] } : { email },
  });

  if (existingUser) {
    return null;
  }

  const password_hash = await bcrypt.hash(input.password, 12);

  try {
    const user = await User.create({
      email,
      phone,
      password_hash,
      display_name,
    });

    return user;
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      return null;
    }
    throw error;
  }
}

export async function loginUser(email: string, password: string) {
  const user = await User.findOne({
    where: { email: email.trim().toLowerCase() },
  });

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return { status: "INVALID_CREDENTIALS" as const };
  }

  if (user.status !== "ACTIVE") {
    return { status: "SUSPENDED" as const };
  }

  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) {
    throw new Error("JWT_ACCESS_SECRET is not configured");
  }

  const accessToken = jwt.sign(
    { userId: user.user_id, role: user.role },
    secret,
    { expiresIn: "15m" },
  );

  const safeUser = user.get({ plain: true });
  delete safeUser.password_hash;

  return { status: "OK" as const, accessToken, user: safeUser };
}

export async function requestPasswordReset(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ where: { email: normalizedEmail } });

  if (!user || user.status !== "ACTIVE") {
    return null;
  }

  await VerificationCode.update(
    { used_at: new Date() },
    {
      where: {
        destination: normalizedEmail,
        purpose: "RESET_PASSWORD",
        used_at: null,
      },
    },
  );

  const code = crypto.randomInt(100000, 1000000).toString();
  const code_hash = await bcrypt.hash(code, 10);
  const expires_at = new Date(Date.now() + 15 * 60 * 1000);

  await VerificationCode.create({
    user_id: user.user_id,
    destination: normalizedEmail,
    purpose: "RESET_PASSWORD",
    code_hash,
    expires_at,
  });

  const isProduction = process.env.IS_PRODUCTION === "true";
  if (!isProduction) {
    console.info(`[DEV] Password reset code for ${normalizedEmail}: ${code}`);
  }

  await sendMail({
    to: normalizedEmail,
    subject: "Your password reset code",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="margin: 0 0 16px;">Password reset</h2>
        <p>Hi ${escapeHtml(user.display_name ?? "")},</p>
        <p>Use the code below to reset your password. It expires in 15 minutes.</p>
        <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; margin: 24px 0;">${code}</p>
        <p style="color: #666; font-size: 13px;">If you didn't request this, you can ignore this email.</p>
      </div>
    `,
  });

  return { expiresAt: expires_at };
}

export async function resetUserPassword(
  email: string,
  code: string,
  newPassword: string,
) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ where: { email: normalizedEmail } });

  if (!user || user.status !== "ACTIVE") {
    return { status: "INVALID_CODE" as const };
  }

  const record = await VerificationCode.findOne({
    where: {
      destination: normalizedEmail,
      purpose: "RESET_PASSWORD",
      used_at: null,
    },
    order: [["verification_code_id", "DESC"]],
  });

  if (!record || record.expires_at < new Date() || record.attempts >= 5) {
    return { status: "INVALID_CODE" as const };
  }

  const isMatch = await bcrypt.compare(code.trim(), record.code_hash);
  if (!isMatch) {
    const nextAttempts = record.attempts + 1;
    await record.update({
      attempts: nextAttempts,
      ...(nextAttempts >= 5 ? { used_at: new Date() } : {}),
    });
    return { status: "INVALID_CODE" as const };
  }

  const password_hash = await bcrypt.hash(newPassword, 12);

  await sequelize.transaction(async (transaction) => {
    await record.update({ used_at: new Date() }, { transaction });
    await user.update({ password_hash }, { transaction });
    await RefreshToken.update(
      { revoked_at: new Date() },
      { where: { user_id: user.user_id, revoked_at: null }, transaction },
    );
  });

  return { status: "OK" as const };
}
