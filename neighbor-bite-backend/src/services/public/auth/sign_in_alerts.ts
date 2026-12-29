import crypto from "crypto";
import { AuditLog, sequelize } from "../../../models";
import { maskEmail } from "../../admin/users/admin_users.service";
import { notify } from "../notifications/notify.service";

/** The browser signing in. id is a random value kept in a long-lived cookie. */
export interface SignInDevice {
  id: string;
  userAgent: string | undefined;
}

export const SIGN_IN_ACTION = "USER_SIGNED_IN";
export const PASSWORD_CHANGED_ACTION = "PASSWORD_CHANGED";
export const LOCKOUT_ACTION = "LOGIN_LOCKED";

/**
 * Adds a sign-in to the audit log, and alerts the user if this browser has never
 * signed in to their account before. The first sign-in on record has nothing to
 * be compared with, so it doesn't alert. Never throws: a problem here must not
 * stop anyone from logging in.
 */
export async function recordSignIn(userId: number, device: SignInDevice, ip: string) {
  try {
    const deviceHash = crypto.createHash("sha256").update(device.id).digest("hex");
    const signIns = { actor_user_id: userId, action: SIGN_IN_ACTION };
    const [known, any] = await Promise.all([
      AuditLog.findOne({ where: { ...signIns, "details.device": deviceHash }, attributes: ["audit_log_id"] }),
      AuditLog.findOne({ where: signIns, attributes: ["audit_log_id"] }),
    ]);
    const browser = describeBrowser(device.userAgent);

    await sequelize.transaction(async (transaction) => {
      await AuditLog.create(
        {
          actor_user_id: userId,
          action: SIGN_IN_ACTION,
          entity_type: "user",
          entity_id: userId,
          details: { device: deviceHash, browser },
          ip_address: ip,
        },
        { transaction },
      );
      if (any && !known) {
        await notify(
          [
            {
              user_id: userId,
              type: "NEW_SIGN_IN",
              title: "New sign-in to your account",
              message: `Your account was just signed in to from a new device (${browser}). If this wasn't you, change your password and log out your other sessions in Settings.`,
            },
          ],
          transaction,
        );
      }
    });
  } catch (error) {
    console.error("Sign-in not recorded:", error instanceof Error ? error.message : error);
  }
}

/**
 * Adds a login lockout (too many wrong passwords) to the audit log, once per
 * lockout. userId is null when no account has that email. Never throws.
 */
export async function recordLockout(email: string, userId: number | null, ip: string) {
  try {
    await AuditLog.create({
      actor_user_id: null,
      action: LOCKOUT_ACTION,
      entity_type: userId ? "user" : null,
      entity_id: userId,
      details: { email: maskEmail(email.trim().toLowerCase()) },
      ip_address: ip,
    });
  } catch (error) {
    console.error("Lockout not recorded:", error instanceof Error ? error.message : error);
  }
}

// Order matters: Edge, Opera and Samsung Internet also say "Chrome", and Chrome also says "Safari".
const BROWSERS: [RegExp, string][] = [
  [/Edg/, "Edge"],
  [/OPR\//, "Opera"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];

/** "Chrome on Windows" */
function describeBrowser(userAgent = "") {
  const find = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = find(BROWSERS) ?? "Unknown browser";
  const system = find(SYSTEMS);
  return system ? `${browser} on ${system}` : browser;
}
