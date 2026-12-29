import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Op, UniqueConstraintError, type Transaction } from "sequelize";
import {
  AuditLog,
  PasswordHistory,
  RefreshToken,
  sequelize,
  User,
  VerificationCode,
  type UserStatus,
} from "../../../models";
import { sendMail } from "../../../config/mail.config";
import { forgetAccount } from "../../../middleware/account_status";
import { liftExpiredSuspensions, suspendedUntil } from "../../admin/users/suspension.service";
import { env } from "../../../config/env";
import { notify } from "../notifications/notify.service";
import {
  clearFailedLogins,
  getLockout,
  recordFailedLogin,
} from "./login_attempts";
import { PASSWORD_CHANGED_ACTION, recordLockout, recordSignIn, type SignInDevice } from "./sign_in_alerts";
import { setting } from "../settings/settings.service";

// Kept here too for the files that import it from auth.service.
export { escapeHtml } from "../../../utils/html";
import { escapeHtml } from "../../../utils/html";

function toSafeUser(user: User) {
  const { password_hash, ...safeUser } = user.get({ plain: true });
  return safeUser;
}

const REFRESH_TOKEN_DAYS = 7;
const RESET_CODE_TTL_MINUTES = 10;
const CAN_RESET_STATUSES: UserStatus[] = ["ACTIVE", "DEACTIVATED"];
const MAX_CODE_ATTEMPTS = 5;
// A new password must differ from this many recent passwords (the current
// one included), so PASSWORD_HISTORY_COUNT - 1 old hashes are kept.
export const PASSWORD_HISTORY_COUNT = 3;

// Only the hash of a refresh token is stored in the database.
const hashToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

// Used by login and refresh: a short-lived JWT access token (15 minutes, unless
// an admin changes it) plus a new 7-day refresh token saved in the refresh_tokens table.
async function createTokens(user: User, transaction?: Transaction) {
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

  // sid = this login's refresh token row, so /api/me/sessions can tell which
  // session is the current one. It changes each time the session is refreshed.
  const accessToken = jwt.sign(
    { userId: user.user_id, role: user.role, sid: saved.refresh_token_id },
    env.jwtAccessSecret,
    { expiresIn: (await setting("security.access_token_minutes")) * 60 },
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

export async function registerUser(input: RegisterUserInput, device: SignInDevice, ip: string) {
  const email = input.email.trim().toLowerCase();
  const display_name = input.display_name.trim();
  const phone = input.phone?.trim() || null;

  const existingUser = await User.findOne({
    where: phone ? { [Op.or]: [{ email }, { phone }] } : { email },
  });

  if (existingUser) {
    return { status: "ALREADY_EXISTS" as const };
  }

  const password_hash = await bcrypt.hash(input.password, 12);

  try {
    // There is no verification step: a new account is active straight away
    // and the user is logged in, so the user and the first tokens are
    // created together.
    const { user, tokens } = await sequelize.transaction(async (transaction) => {
      const created = await User.create(
        { email, phone, password_hash, display_name },
        { transaction },
      );
      return { user: created, tokens: await createTokens(created, transaction) };
    });

    // The browser they registered with is the first one we know.
    await recordSignIn(user.user_id, device, ip);
    return { status: "OK" as const, ...tokens, user: toSafeUser(user) };
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      return { status: "ALREADY_EXISTS" as const };
    }
    throw error;
  }
}

export async function loginUser(email: string, password: string, device: SignInDevice, ip: string) {
  const lockedForSeconds = await getLockout(email, ip);
  if (lockedForSeconds !== null) {
    return { status: "LOCKED" as const, retryAfterSeconds: lockedForSeconds };
  }

  const user = await User.findOne({
    where: { email: email.trim().toLowerCase() },
  });

  // Unknown emails count as failures too, so the response doesn't reveal
  // whether an account exists.
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    const { attemptsLeft, retryAfterSeconds } = await recordFailedLogin(email, ip);
    if (retryAfterSeconds !== null) {
      await recordLockout(email, user?.user_id ?? null, ip);
      return { status: "LOCKED" as const, retryAfterSeconds };
    }
    return { status: "INVALID_CREDENTIALS" as const, attemptsLeft };
  }

  await clearFailedLogins(email, ip);

  // A suspension whose time is up ends now, without waiting for the job.
  if (user.status === "SUSPENDED" && (await liftExpiredSuspensions(user.user_id)) > 0) {
    await user.reload();
  }

  // Logging in to a deactivated account reactivates it (wireframe U26).
  const reactivated = user.status === "DEACTIVATED";
  if (reactivated) {
    await sequelize.transaction(async (transaction) => {
      await user.update({ status: "ACTIVE" }, { transaction });
      await AuditLog.create(
        {
          actor_user_id: user.user_id,
          action: "ACCOUNT_REACTIVATED",
          entity_type: "user",
          entity_id: user.user_id,
          ip_address: ip,
        },
        { transaction },
      );
    });
    forgetAccount(user.user_id);
  }

  if (user.status !== "ACTIVE") {
    return { status: "SUSPENDED" as const, until: user.status === "SUSPENDED" ? await suspendedUntil(user.user_id) : null };
  }

  const tokens = await createTokens(user);
  await recordSignIn(user.user_id, device, ip);

  return { status: "OK" as const, ...tokens, user: toSafeUser(user), reactivated };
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

  // Deactivated users may reset too; logging in afterwards reactivates them.
  if (!user || !CAN_RESET_STATUSES.includes(user.status)) {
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
  const expires_at = new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60 * 1000);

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
        <p>Use the code below to reset your password. It expires in ${RESET_CODE_TTL_MINUTES} minutes.</p>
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
  ip: string | null,
) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ where: { email: normalizedEmail } });

  if (!user || !CAN_RESET_STATUSES.includes(user.status)) {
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

  if (!record || record.expires_at < new Date() || record.attempts >= MAX_CODE_ATTEMPTS) {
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

  // The code stays unused here, so the user can pick another password and retry.
  if (await isRecentPassword(user, newPassword)) {
    return { status: "PASSWORD_REUSED" as const };
  }

  const password_hash = await bcrypt.hash(newPassword, 12);

  await sequelize.transaction(async (transaction) => {
    await record.update({ used_at: new Date() }, { transaction });
    await PasswordHistory.create(
      { user_id: user.user_id, password_hash: user.password_hash },
      { transaction },
    );
    await user.update({ password_hash }, { transaction });
    await pruneOldPasswords(user.user_id, transaction);
    await RefreshToken.update(
      { revoked_at: new Date() },
      { where: { user_id: user.user_id, revoked_at: null }, transaction },
    );
    await passwordChanged(user.user_id, "RESET", ip, transaction);
  });

  return { status: "OK" as const };
}

// Logged-in password change. Logs out every other session; the session in
// keepSessionId (the caller's) stays logged in.
export async function changeUserPassword(
  userId: number,
  currentPassword: string,
  newPassword: string,
  keepSessionId: number | undefined,
  ip: string | null,
) {
  const user = await User.findByPk(userId);
  if (!user || user.status !== "ACTIVE") {
    return { status: "NOT_FOUND" as const };
  }

  if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
    return { status: "WRONG_PASSWORD" as const };
  }

  if (await isRecentPassword(user, newPassword)) {
    return { status: "PASSWORD_REUSED" as const };
  }

  const password_hash = await bcrypt.hash(newPassword, 12);

  await sequelize.transaction(async (transaction) => {
    await PasswordHistory.create(
      { user_id: user.user_id, password_hash: user.password_hash },
      { transaction },
    );
    await user.update({ password_hash }, { transaction });
    await pruneOldPasswords(user.user_id, transaction);
    await RefreshToken.update(
      { revoked_at: new Date() },
      {
        where: {
          user_id: user.user_id,
          revoked_at: null,
          ...(keepSessionId ? { refresh_token_id: { [Op.ne]: keepSessionId } } : {}),
        },
        transaction,
      },
    );
    await passwordChanged(user.user_id, "CHANGED", ip, transaction);
  });

  return { status: "OK" as const };
}

/** Adds the change to the audit log and tells the user. */
async function passwordChanged(userId: number, how: "CHANGED" | "RESET", ip: string | null, transaction: Transaction) {
  await AuditLog.create(
    {
      actor_user_id: userId,
      action: PASSWORD_CHANGED_ACTION,
      entity_type: "user",
      entity_id: userId,
      details: { method: how === "RESET" ? "email code" : "current password" },
      ip_address: ip,
    },
    { transaction },
  );
  const whatHappened =
    how === "RESET"
      ? "Your password was reset, and every session was logged out."
      : "Your password was changed, and your other sessions were logged out.";
  await notify(
    [
      {
        user_id: userId,
        type: "PASSWORD_CHANGED",
        title: "Your password was changed",
        message: `${whatHappened} If this wasn't you, use "Forgot password" on the login page straight away.`,
      },
    ],
    transaction,
  );
}

// ---------------------------------------------------------------------------
// Password history
// ---------------------------------------------------------------------------

const NEWEST_FIRST: [string, string][] = [
  ["created_at", "DESC"],
  ["password_history_id", "DESC"],
];

/** True when the password matches the current one or one of the recent old ones. */
async function isRecentPassword(user: User, password: string) {
  const previous = await PasswordHistory.findAll({
    where: { user_id: user.user_id },
    order: NEWEST_FIRST,
    limit: PASSWORD_HISTORY_COUNT - 1,
  });

  const hashes = [user.password_hash, ...previous.map((row) => row.password_hash)];
  for (const hash of hashes) {
    if (await bcrypt.compare(password, hash)) return true;
  }
  return false;
}

/** Keeps only the old hashes that isRecentPassword still checks. */
async function pruneOldPasswords(userId: number, transaction: Transaction) {
  const stale = await PasswordHistory.findAll({
    attributes: ["password_history_id"],
    where: { user_id: userId },
    order: NEWEST_FIRST,
    offset: PASSWORD_HISTORY_COUNT - 1,
    // MySQL needs a LIMIT whenever OFFSET is used
    limit: 1000,
    transaction,
  });

  if (stale.length > 0) {
    await PasswordHistory.destroy({
      where: { password_history_id: stale.map((row) => row.password_history_id) },
      transaction,
    });
  }
}
