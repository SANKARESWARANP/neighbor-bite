// Every notification goes through notify(), so the user's notification settings
// are applied in one place.
//
// - In-app: always saved, in the caller's transaction. If the action rolls back,
//   so does its notification.
// - Email: sent after the commit, only for the types in EMAIL_RULES and only if
//   the user's settings allow it. An email that fails is logged and never undoes
//   or delays the action.

import { Op, type Transaction } from "sequelize";
import { env } from "../../../config/env";
import { sendMail } from "../../../config/mail.config";
import { Notification, NotificationPreference, User } from "../../../models";
import { escapeHtml } from "../../../utils/html";

export interface Notice {
  user_id: number;
  type: string;
  title: string;
  message: string;
  related_food_post_id?: number | null;
  related_reservation_id?: number | null;
}

/**
 * Which types are emailed, and the setting that turns the email off.
 * SECURITY emails can't be turned off. Types not listed are in-app only: things
 * the user just did themselves, and admin actions that send their own email.
 */
const EMAIL_RULES: Record<string, "reservation_updates" | "pickup_reminders" | "SECURITY"> = {
  RESERVATION_CREATED: "reservation_updates",
  RESERVATION_CANCELLED_BY_RECEIVER: "reservation_updates",
  RESERVATION_CANCELLED_BY_PROVIDER: "reservation_updates",
  RESERVATION_CANCELLED_BY_ADMIN: "reservation_updates",
  YOUR_RESERVATION_CANCELLED_BY_ADMIN: "reservation_updates",
  FOOD_POST_CANCELLED: "reservation_updates",
  FOOD_POST_CHANGED: "reservation_updates",
  COLLECTION_COMPLETED: "reservation_updates",
  COLLECTION_REMINDER: "pickup_reminders",
  DEADLINE_APPROACHING: "pickup_reminders",
  PASSWORD_CHANGED: "SECURITY",
  NEW_SIGN_IN: "SECURITY",
};

/** Sent to the food's provider, so they open the provider's page of the post. */
export const PROVIDER_TYPES = [
  "RESERVATION_CREATED",
  "RESERVATION_CANCELLED_BY_RECEIVER",
  "RESERVATION_CANCELLED_BY_ADMIN",
  "COLLECTION_VERIFIED",
  "DEADLINE_APPROACHING",
  "FOOD_POST_HIDDEN",
  "FOOD_POST_UNHIDDEN",
  "FOOD_POST_REMOVED",
];

/** Sent to someone who reserved the food. */
export const RECEIVER_TYPES = [
  "RESERVATION_CONFIRMED",
  "RESERVATION_CANCELLED_BY_PROVIDER",
  "YOUR_RESERVATION_CANCELLED_BY_ADMIN",
  "FOOD_POST_CANCELLED",
  "FOOD_POST_CHANGED",
  "COLLECTION_REMINDER",
  "COLLECTION_COMPLETED",
  "SAFETY_ALERT",
];

/** The page a notification opens, in the app and from its email. */
export function notificationLink(notice: Notice): string | null {
  const { type, related_food_post_id: postId, related_reservation_id: reservationId } = notice;
  if (type === "PASSWORD_CHANGED" || type === "NEW_SIGN_IN") return "/settings";
  if (type === "REPORT_URGENT") return "/admin/reports";
  if (PROVIDER_TYPES.includes(type)) return postId ? `/my/posts/${postId}` : null;
  if (reservationId) return `/my/reservations/${reservationId}`;
  return postId ? `/food/${postId}` : null;
}

/** Saves the notifications now and emails them once the transaction commits. */
export async function notify(notices: Notice[], transaction: Transaction) {
  if (notices.length === 0) return;
  await Notification.bulkCreate(
    notices.map((notice) => ({ ...notice })),
    { transaction },
  );

  const toEmail = notices.filter((notice) => notice.type in EMAIL_RULES);
  if (toEmail.length > 0) {
    transaction.afterCommit(() => {
      const sending = sendEmails(toEmail).finally(() => pending.delete(sending));
      pending.add(sending);
    });
  }
}

const pending = new Set<Promise<void>>();

/** Waits for emails still being sent, but no longer than maxMs. Used when the server stops. */
export async function emailsSettled(maxMs = 5000) {
  await Promise.race([
    Promise.all(pending),
    new Promise((resolve) => setTimeout(resolve, maxMs).unref()),
  ]);
}

// Never rejects: nobody is waiting for it.
async function sendEmails(notices: Notice[]) {
  try {
    const userIds = [...new Set(notices.map((notice) => notice.user_id))];
    const [users, settings] = await Promise.all([
      User.findAll({
        where: { user_id: userIds, status: { [Op.ne]: "DELETED" } },
        attributes: ["user_id", "email", "display_name"],
      }),
      NotificationPreference.findAll({ where: { user_id: userIds } }),
    ]);
    const userById = new Map(users.map((user) => [user.user_id, user]));
    const settingsById = new Map(settings.map((row) => [row.user_id, row]));

    // One at a time, so a post with many reservations doesn't open many SMTP connections.
    for (const notice of notices) {
      const user = userById.get(notice.user_id);
      if (!user || !wantsEmail(notice.type, settingsById.get(notice.user_id))) continue;
      try {
        await sendMail({ to: user.email, subject: notice.title, html: emailHtml(user.display_name, notice) });
      } catch (error) {
        console.warn(`${notice.type} email not sent:`, error instanceof Error ? error.message : error);
      }
    }
  } catch (error) {
    console.error("Notification emails failed:", error instanceof Error ? error.message : error);
  }
}

/** No saved row means the defaults: everything on. */
function wantsEmail(type: string, settings: NotificationPreference | undefined) {
  const rule = EMAIL_RULES[type];
  if (rule === "SECURITY" || !settings) return true;
  return settings.email_enabled && settings[rule];
}

function emailHtml(name: string | null, notice: Notice) {
  const link = notificationLink(notice);
  const security = EMAIL_RULES[notice.type] === "SECURITY";
  const appUrl = env.clientOrigins[0].replace(/\/$/, "");
  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
      <h2 style="margin: 0 0 16px;">${escapeHtml(notice.title)}</h2>
      <p>Hi ${escapeHtml(name ?? "")},</p>
      <p>${escapeHtml(notice.message)}</p>
      ${link ? `<p style="margin: 24px 0;"><a href="${escapeHtml(appUrl + link)}">Open in NeighborBite</a></p>` : ""}
      <p style="color: #666; font-size: 13px;">${
        security
          ? "NeighborBite sends security emails to every account."
          : "You can turn these emails off in Settings, under Notifications."
      }</p>
    </div>
  `;
}
