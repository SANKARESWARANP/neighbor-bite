import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Op, UniqueConstraintError, type Transaction } from "sequelize";
import {
  RefreshToken,
  sequelize,
  User,
  VerificationCode,
} from "../../../models";
import { sendMail } from "../../../config/mail.config";
import { env } from "../../../config/env";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toSafeUser(user: User) {
  const { password_hash, ...safeUser } = user.get({ plain: true });
  return safeUser;
}

const REFRESH_TOKEN_DAYS = 7;

// Only the hash of a refresh token is stored in the database.
const hashToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

// Used by login and refresh: a 15-minute JWT access token plus a new
// 7-day refresh token saved in the refresh_tokens table.
async function createTokens(user: User, transaction?: Transaction) {
  const accessToken = jwt.sign({ userId: user.user_id, role: user.role }, env.jwtAccessSecret, {
    expiresIn: "15m",
  });

  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const refreshTokenExpiresAt = new Date(
    Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
  );

  const saved = await RefreshToken.create(
    {
      user_id: user.user_id,
      token_hash: hashToken(refreshToken),
      expires_at: refreshTokenExpiresAt,
    },
    { transaction },
  );

  return {
    accessToken,
    refreshToken,
    refreshTokenExpiresAt,
    refreshTokenId: saved.refresh_token_id,
  };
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

    try {
      await sendEmailVerificationCode(user);
    } catch (error) {
      console.error("Sending verification email failed:", error);
    }

    return toSafeUser(user);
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

  if (!user.email_verified_at) {
    return { status: "EMAIL_NOT_VERIFIED" as const };
  }

  const tokens = await createTokens(user);

  return { status: "OK" as const, ...tokens, user: toSafeUser(user) };
}

export async function refreshSession(refreshToken: string) {
  return sequelize.transaction(async (transaction) => {
    const oldToken = await RefreshToken.findOne({
      where: { token_hash: hashToken(refreshToken) },
      lock: true,
      transaction,
    });

    if (!oldToken || oldToken.expires_at < new Date()) {
      return { status: "INVALID_TOKEN" as const };
    }

    if (oldToken.revoked_at) {
      if (oldToken.replaced_by_token_id) {
        await RefreshToken.update(
          { revoked_at: new Date() },
          { where: { user_id: oldToken.user_id, revoked_at: null }, transaction },
        );
      }
      return { status: "INVALID_TOKEN" as const };
    }

    const user = await User.findByPk(oldToken.user_id, { transaction });
    if (!user || user.status !== "ACTIVE") {
      await oldToken.update({ revoked_at: new Date() }, { transaction });
      return { status: "SUSPENDED" as const };
    }

    const tokens = await createTokens(user, transaction);
    await oldToken.update(
      { revoked_at: new Date(), replaced_by_token_id: tokens.refreshTokenId },
      { transaction },
    );

    return { status: "OK" as const, ...tokens, user: toSafeUser(user) };
  });
}

export async function logoutSession(refreshToken: string) {
  await RefreshToken.update(
    { revoked_at: new Date() },
    { where: { token_hash: hashToken(refreshToken), revoked_at: null } },
  );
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

  if (!env.isProduction) {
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

// ---------------------------------------------------------------------------
// Email verification
// ---------------------------------------------------------------------------

const EMAIL_CODE_TTL_MINUTES = 10;
const EMAIL_CODE_RESEND_COOLDOWN_SECONDS = 60;
const MAX_CODE_ATTEMPTS = 5;

async function sendEmailVerificationCode(user: User) {
  const email = user.email;

  await VerificationCode.update(
    { used_at: new Date() },
    { where: { destination: email, purpose: "VERIFY_EMAIL", used_at: null } },
  );

  const code = crypto.randomInt(100000, 1000000).toString();
  const code_hash = await bcrypt.hash(code, 10);
  const expires_at = new Date(Date.now() + EMAIL_CODE_TTL_MINUTES * 60 * 1000);

  await VerificationCode.create({
    user_id: user.user_id,
    destination: email,
    purpose: "VERIFY_EMAIL",
    code_hash,
    expires_at,
  });

  if (!env.isProduction) {
    console.info(`[DEV] Email verification code for ${email}: ${code}`);
  }

  await sendMail({
    to: email,
    subject: "Verify your email",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="margin: 0 0 16px;">Verify your email</h2>
        <p>Hi ${escapeHtml(user.display_name ?? "")},</p>
        <p>Use the code below to verify your email address. It expires in ${EMAIL_CODE_TTL_MINUTES} minutes.</p>
        <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; margin: 24px 0;">${code}</p>
        <p style="color: #666; font-size: 13px;">If you didn't create an account, you can ignore this email.</p>
      </div>
    `,
  });

  return { expiresAt: expires_at };
}

export async function verifyEmailCode(email: string, code: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ where: { email: normalizedEmail } });

  if (!user) {
    return { status: "INVALID_CODE" as const };
  }

  if (user.status !== "ACTIVE") {
    return { status: "SUSPENDED" as const };
  }

  if (user.email_verified_at) {
    return { status: "ALREADY_VERIFIED" as const };
  }

  const record = await VerificationCode.findOne({
    where: {
      destination: normalizedEmail,
      purpose: "VERIFY_EMAIL",
      used_at: null,
    },
    order: [["verification_code_id", "DESC"]],
  });

  if (
    !record ||
    record.expires_at < new Date() ||
    record.attempts >= MAX_CODE_ATTEMPTS
  ) {
    return { status: "INVALID_CODE" as const };
  }

  const isMatch = await bcrypt.compare(code.trim(), record.code_hash);
  if (!isMatch) {
    const nextAttempts = record.attempts + 1;
    await record.update({
      attempts: nextAttempts,
      ...(nextAttempts >= MAX_CODE_ATTEMPTS ? { used_at: new Date() } : {}),
    });
    return { status: "INVALID_CODE" as const };
  }

  const tokens = await sequelize.transaction(async (transaction) => {
    const now = new Date();
    await record.update({ used_at: now }, { transaction });
    await user.update({ email_verified_at: now }, { transaction });
    return createTokens(user, transaction);
  });

  return { status: "OK" as const, ...tokens, user: toSafeUser(user) };
}

export async function resendEmailVerificationCode(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ where: { email: normalizedEmail } });

  if (!user || user.status !== "ACTIVE" || user.email_verified_at) {
    return { status: "OK" as const };
  }

  const latest = await VerificationCode.findOne({
    where: { destination: normalizedEmail, purpose: "VERIFY_EMAIL" },
    order: [["verification_code_id", "DESC"]],
  });

  if (latest) {
    const elapsedSeconds = (Date.now() - latest.created_at.getTime()) / 1000;
    if (elapsedSeconds < EMAIL_CODE_RESEND_COOLDOWN_SECONDS) {
      return {
        status: "COOLDOWN" as const,
        retryAfterSeconds: Math.ceil(
          EMAIL_CODE_RESEND_COOLDOWN_SECONDS - elapsedSeconds,
        ),
      };
    }
  }

  await sendEmailVerificationCode(user);

  return { status: "OK" as const };
}
