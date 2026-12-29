// Closing an account (wireframe screen U26, "Danger zone").
//
// Deactivate: deactivateAccount hides the account and logs it out everywhere.
// Nothing is deleted; logging in again reactivates it (see loginUser).
//
// Delete:
// 1. requestDeletionCode: checks the password and that nothing is in
//    progress, then emails a 6-digit code.
// 2. deleteAccount: checks the password and code again, then anonymises the
//    user. The users row stays so food posts, reservations, reviews and
//    reports keep their history; everything private is removed.

import crypto from "crypto";
import bcrypt from "bcrypt";
import { Op } from "sequelize";
import { sendMail } from "../../../config/mail.config";
import { env } from "../../../config/env";
import { deleteAvatar } from "../../../middleware/upload";
import {
  Address,
  AiConversation,
  AiMessage,
  AuditLog,
  FoodPost,
  IdempotencyKey,
  Notification,
  NotificationPreference,
  PasswordHistory,
  RefreshToken,
  Reservation,
  sequelize,
  User,
  UserPreference,
  VerificationCode,
} from "../../../models";
import { escapeHtml } from "../auth/auth.service";
import { LOCKOUT_ACTION, PASSWORD_CHANGED_ACTION, SIGN_IN_ACTION } from "../auth/sign_in_alerts";

const CODE_TTL_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;

const OPEN_POST_STATUSES = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];

/** Posts and reservations that must be finished or cancelled first. */
async function countOpenItems(userId: number) {
  const [posts, reservations] = await Promise.all([
    FoodPost.count({ where: { owner_id: userId, status: OPEN_POST_STATUSES } }),
    // Overdue ones count as expired (they are marked EXPIRED when next read).
    Reservation.count({ where: { receiver_id: userId, status: "ACTIVE", expires_at: { [Op.gt]: new Date() } } }),
  ]);
  return { posts, reservations };
}

/** Checks shared by deactivating and deleting. Returns the user when it may go ahead. */
async function checkCanClose(userId: number, password: string) {
  const user = await User.findByPk(userId);
  if (!user || user.status !== "ACTIVE") {
    return { status: "NOT_FOUND" as const };
  }
  if (user.role === "ADMIN") {
    return { status: "IS_ADMIN" as const };
  }
  if (!(await bcrypt.compare(password, user.password_hash))) {
    return { status: "WRONG_PASSWORD" as const };
  }

  const open = await countOpenItems(userId);
  if (open.posts > 0 || open.reservations > 0) {
    return { status: "HAS_OPEN_ITEMS" as const, ...open };
  }

  return { status: "OK" as const, user };
}

export async function requestDeletionCode(userId: number, password: string) {
  const check = await checkCanClose(userId, password);
  if (check.status !== "OK") return check;
  const { user } = check;

  // Only the newest code works.
  await VerificationCode.update(
    { used_at: new Date() },
    { where: { user_id: user.user_id, purpose: "DELETE_ACCOUNT", used_at: null } },
  );

  const code = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000);

  const record = await VerificationCode.create({
    user_id: user.user_id,
    destination: user.email,
    purpose: "DELETE_ACCOUNT",
    code_hash: await bcrypt.hash(code, 10),
    expires_at: expiresAt,
  });

  if (!env.isProduction) {
    console.info(`[DEV] Account deletion code for ${user.email}: ${code}`);
  }

  try {
    await sendDeletionEmail(user.email, user.display_name, code);
  } catch (error) {
    // In development the code above is in the console, so carry on.
    if (!env.isProduction) {
      console.warn("[DEV] Deletion email not sent; use the code printed above.");
      return { status: "OK" as const, email: user.email, expiresAt };
    }
    await record.update({ used_at: new Date() });
    throw error;
  }

  return { status: "OK" as const, email: user.email, expiresAt };
}

function sendDeletionEmail(to: string, displayName: string | null, code: string) {
  return sendMail({
    to,
    subject: "Confirm deleting your account",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="margin: 0 0 16px;">Delete your account</h2>
        <p>Hi ${escapeHtml(displayName ?? "")},</p>
        <p>Use the code below to confirm deleting your account. It expires in ${CODE_TTL_MINUTES} minutes.</p>
        <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; margin: 24px 0;">${code}</p>
        <p style="color: #666; font-size: 13px;">If you didn't ask for this, change your password straight away. Your account is safe until the code is used.</p>
      </div>
    `,
  });
}

/** Checks the newest unused code, counting wrong attempts. */
async function useDeletionCode(userId: number, code: string) {
  const record = await VerificationCode.findOne({
    where: { user_id: userId, purpose: "DELETE_ACCOUNT", used_at: null },
    order: [["verification_code_id", "DESC"]],
  });

  if (!record || record.expires_at < new Date() || record.attempts >= MAX_CODE_ATTEMPTS) {
    return false;
  }

  if (!(await bcrypt.compare(code.trim(), record.code_hash))) {
    const attempts = record.attempts + 1;
    await record.update({
      attempts,
      ...(attempts >= MAX_CODE_ATTEMPTS ? { used_at: new Date() } : {}),
    });
    return false;
  }

  return true;
}

export async function deleteAccount(userId: number, password: string, code: string, ip: string | null) {
  const check = await checkCanClose(userId, password);
  if (check.status !== "OK") return check;
  const { user } = check;

  if (!(await useDeletionCode(userId, code))) {
    return { status: "INVALID_CODE" as const };
  }

  const avatarUrl = user.avatar_url;

  await sequelize.transaction(async (transaction) => {
    const byUser = { where: { user_id: userId }, transaction };

    // Private data that nothing else needs.
    await RefreshToken.destroy(byUser);
    await VerificationCode.destroy(byUser);
    await PasswordHistory.destroy(byUser);
    await UserPreference.destroy(byUser);
    await NotificationPreference.destroy(byUser);
    await Notification.destroy(byUser);
    await IdempotencyKey.destroy(byUser);
    // Which browsers and IP addresses they signed in from.
    await AuditLog.destroy({
      where: {
        entity_type: "user",
        entity_id: userId,
        action: [SIGN_IN_ACTION, PASSWORD_CHANGED_ACTION, LOCKOUT_ACTION],
      },
      transaction,
    });

    const conversations = await AiConversation.findAll({
      attributes: ["ai_conversation_id"],
      ...byUser,
    });
    const conversationIds = conversations.map((row) => row.ai_conversation_id);
    if (conversationIds.length > 0) {
      await AiMessage.destroy({ where: { conversation_id: conversationIds }, transaction });
    }
    await AiConversation.destroy(byUser);

    // Past food posts point at their pickup address (ON DELETE RESTRICT), so
    // those addresses are blanked out instead of deleted.
    const usedAddressIds = (
      await FoodPost.findAll({
        attributes: ["pickup_address_id"],
        where: { owner_id: userId },
        group: ["pickup_address_id"],
        transaction,
      })
    ).map((post) => post.pickup_address_id);

    await Address.update(
      {
        label: null,
        address_line: "Address removed",
        city: null,
        latitude: null,
        longitude: null,
        is_default: false,
      },
      { where: { user_id: userId, address_id: usedAddressIds }, transaction },
    );
    await Address.destroy({
      where: { user_id: userId, address_id: { [Op.notIn]: [0, ...usedAddressIds] } },
      transaction,
    });

    // The users row stays (as "Deleted user") so history keeps its links.
    // The random password hash means nobody can log in to it again.
    await user.update(
      {
        email: `deleted-user-${userId}@deleted.invalid`,
        phone: null,
        password_hash: await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10),
        display_name: "Deleted user",
        full_name: null,
        about: null,
        avatar_url: null,
        email_verified_at: null,
        phone_verified_at: null,
        status: "DELETED",
      },
      { transaction },
    );

    await AuditLog.create(
      {
        actor_user_id: userId,
        action: "ACCOUNT_DELETED",
        entity_type: "user",
        entity_id: userId,
        ip_address: ip,
      },
      { transaction },
    );
  });

  // After the commit, so a rollback never leaves a missing photo behind.
  await deleteAvatar(avatarUrl);

  return { status: "OK" as const };
}

export async function deactivateAccount(userId: number, password: string, ip: string | null) {
  const check = await checkCanClose(userId, password);
  if (check.status !== "OK") return check;
  const { user } = check;

  await sequelize.transaction(async (transaction) => {
    await user.update({ status: "DEACTIVATED" }, { transaction });
    // Log out everywhere. Codes are cancelled too, so none is left lying around.
    await RefreshToken.destroy({ where: { user_id: userId }, transaction });
    await VerificationCode.update(
      { used_at: new Date() },
      { where: { user_id: userId, used_at: null }, transaction },
    );
    await AuditLog.create(
      {
        actor_user_id: userId,
        action: "ACCOUNT_DEACTIVATED",
        entity_type: "user",
        entity_id: userId,
        ip_address: ip,
      },
      { transaction },
    );
  });

  return { status: "OK" as const };
}
