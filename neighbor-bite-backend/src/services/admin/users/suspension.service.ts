// Suspending, reactivating and warning users (admin screen A02).
//
// A suspended user can't log in, so they couldn't show a pickup code or verify
// someone else's pickup. Suspending therefore always cancels their active
// reservations and their open food posts, and tells the other people why their
// plans changed (without saying the user was suspended).

import { Op } from "sequelize";
import { sendMail } from "../../../config/mail.config";
import { AppError } from "../../../middleware/error_handler";
import { forgetAccount } from "../../../middleware/account_status";
import { AuditLog, FoodPost, Notification, RefreshToken, Reservation, sequelize, User, UserSuspension } from "../../../models";
import type { FoodPostStatus, SuspensionReason } from "../../../models";
import { escapeHtml } from "../../../utils/html";
import { expireOverduePosts, expireOverdueReservations } from "../../public/expiry/expiry.service";
import { notify, type Notice } from "../../public/notifications/notify.service";
import { nextPostStatus } from "../../public/reservations/reservation.service";

export const SUSPENSION_REASONS = ["NO_SHOWS", "UNSAFE_FOOD", "FRAUD_SPAM", "HARASSMENT", "OTHER"] as const;
export const SUSPENSION_DAYS = [7, 30] as const;

const REASON_TEXT: Record<SuspensionReason, string> = {
  NO_SHOWS: "Repeated no-shows or misuse of reservations",
  UNSAFE_FOOD: "Unsafe food was posted",
  FRAUD_SPAM: "Fraud or spam",
  HARASSMENT: "Harassment of other users",
  OTHER: "A breach of the community rules",
};

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];
const DAY_MS = 24 * 60 * 60 * 1000;

function formatDate(date: Date) {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "until 24 Jan 2027" or "permanently". */
export function suspensionSpan(until: Date | null) {
  return until ? `until ${formatDate(until)}` : "permanently";
}

/** Emails are a courtesy: a failure is logged and never undoes the action. */
async function emailUser(to: string, subject: string, paragraphs: string[]) {
  try {
    await sendMail({
      to,
      subject,
      html: `<div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        ${paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
        <p style="color: #666; font-size: 13px;">NeighborBite</p>
      </div>`,
    });
  } catch (error) {
    console.warn(`Account email "${subject}" not sent:`, error instanceof Error ? error.message : error);
  }
}

/** The suspension in force for a user, if any. */
export function currentSuspension(userId: number) {
  return UserSuspension.findOne({
    where: { user_id: userId, lifted_at: null },
    order: [["user_suspension_id", "DESC"]],
  });
}

export interface SuspendInput {
  reason: SuspensionReason;
  /** 7 or 30; null = permanent */
  days: number | null;
  /** For admins only; never shown to the user */
  note: string | null;
}

/** POST /api/admin/users/:id/suspend */
export async function suspendUser(adminId: number, userId: number, input: SuspendInput, ip: string | null) {
  if (userId === adminId) throw new AppError(400, "You can't suspend your own account", "SELF");

  // Overdue items become EXPIRED first, so only live ones are cancelled.
  await expireOverdueReservations({ receiver_id: userId });
  await expireOverduePosts({ owner_id: userId });

  const until = input.days === null ? null : new Date(Date.now() + input.days * DAY_MS);

  const result = await sequelize.transaction(async (transaction) => {
    const lock = transaction.LOCK.UPDATE;
    const user = await User.findByPk(userId, { lock, transaction });
    if (!user || user.status === "DELETED") throw new AppError(404, "User not found", "NOT_FOUND");
    if (user.role === "ADMIN") throw new AppError(409, "Admins can't be suspended", "IS_ADMIN");
    if (user.status === "SUSPENDED") throw new AppError(409, "This user is already suspended", "ALREADY_SUSPENDED");

    // Lock order everywhere: posts first, then reservations, so this can't
    // deadlock with a reservation or pickup happening at the same moment.
    const ownPosts = await FoodPost.findAll({
      where: { owner_id: userId, status: OPEN_STATUSES },
      attributes: ["food_post_id"],
      transaction,
    });
    const ownReservations = await Reservation.findAll({
      where: { receiver_id: userId, status: "ACTIVE" },
      attributes: ["food_post_id"],
      transaction,
    });
    const postIds = [...new Set([...ownPosts, ...ownReservations].map((row) => row.food_post_id))];
    const posts = postIds.length
      ? await FoodPost.findAll({ where: { food_post_id: postIds }, order: [["food_post_id", "ASC"]], lock, transaction })
      : [];
    const postById = new Map(posts.map((post) => [post.food_post_id, post]));
    const reservations = postIds.length
      ? await Reservation.findAll({
          where: { food_post_id: postIds, status: "ACTIVE" },
          order: [["reservation_id", "ASC"]],
          lock,
          transaction,
        })
      : [];

    const audits: Record<string, unknown>[] = [];
    const notices: Notice[] = [];

    // 1. Their reservations on other people's posts: the food goes back.
    const cancelledReservations = reservations.filter((r) => r.receiver_id === userId);
    for (const reservation of cancelledReservations) {
      const post = postById.get(reservation.food_post_id)!;
      if (OPEN_STATUSES.includes(post.status)) post.available_quantity += reservation.quantity;
      post.reserved_quantity = Math.max(0, post.reserved_quantity - reservation.quantity);
      post.status = nextPostStatus(post);
      audits.push({
        actor_user_id: adminId,
        action: "RESERVATION_CANCELLED",
        entity_type: "reservation",
        entity_id: reservation.reservation_id,
        details: { by: "admin", reason: "ACCOUNT_SUSPENDED", quantity: reservation.quantity, food_post_id: post.food_post_id, receiver_id: userId },
        ip_address: ip,
      });
      notices.push({
        user_id: post.owner_id,
        type: "RESERVATION_CANCELLED_BY_ADMIN",
        title: "A reservation on your post was cancelled",
        message: `The NeighborBite team cancelled a reservation of ${reservation.quantity} ${post.quantity_unit} on ${post.title}.${
          OPEN_STATUSES.includes(post.status) ? " The food is available to others again." : ""
        }`,
        related_food_post_id: post.food_post_id,
        related_reservation_id: reservation.reservation_id,
      });
    }
    if (cancelledReservations.length) {
      await Reservation.update(
        { status: "CANCELLED_BY_ADMIN", otp_hash: null, qr_nonce_hash: null },
        { where: { reservation_id: cancelledReservations.map((r) => r.reservation_id) }, transaction },
      );
    }

    // 2. Their own open posts: cancelled, with every reservation on them.
    const cancelledPosts = posts.filter((post) => post.owner_id === userId && OPEN_STATUSES.includes(post.status));
    const onTheirPosts = reservations.filter((r) => postById.get(r.food_post_id)?.owner_id === userId);
    for (const post of cancelledPosts) {
      const active = onTheirPosts.filter((r) => r.food_post_id === post.food_post_id);
      post.status = "CANCELLED";
      post.reserved_quantity = 0;
      audits.push({
        actor_user_id: adminId,
        action: "FOOD_POST_CANCELLED",
        entity_type: "food_post",
        entity_id: post.food_post_id,
        details: {
          by: "admin",
          reason: "OWNER_SUSPENDED",
          message: null,
          cancelled_reservations: active.length,
          released_quantity: active.reduce((sum, r) => sum + r.quantity, 0),
          reservation_ids: active.map((r) => r.reservation_id),
        },
        ip_address: ip,
      });
      for (const r of active) {
        notices.push({
          user_id: r.receiver_id,
          type: "FOOD_POST_CANCELLED",
          title: "A food post you reserved was cancelled",
          message: `The NeighborBite team removed ${post.title}, so your reservation of ${r.quantity} ${post.quantity_unit} was cancelled. Please don't go to collect it.`,
          related_food_post_id: post.food_post_id,
          related_reservation_id: r.reservation_id,
        });
      }
    }
    if (onTheirPosts.length) {
      await Reservation.update(
        { status: "CANCELLED_BY_POST", otp_hash: null, qr_nonce_hash: null },
        { where: { reservation_id: onTheirPosts.map((r) => r.reservation_id) }, transaction },
      );
    }
    for (const post of posts) {
      if (post.changed()) await post.save({ transaction });
    }

    // 3. The account itself: blocked and logged out everywhere.
    await user.update({ status: "SUSPENDED" }, { transaction });
    const suspension = await UserSuspension.create(
      { user_id: userId, reason: input.reason, note: input.note, until, suspended_by: adminId },
      { transaction },
    );
    await RefreshToken.update({ revoked_at: new Date() }, { where: { user_id: userId, revoked_at: null }, transaction });

    audits.push({
      actor_user_id: adminId,
      action: "USER_SUSPENDED",
      entity_type: "user",
      entity_id: userId,
      details: {
        reason: input.reason,
        until,
        note: input.note,
        user_suspension_id: suspension.user_suspension_id,
        cancelled_reservation_ids: cancelledReservations.map((r) => r.reservation_id),
        cancelled_post_ids: cancelledPosts.map((p) => p.food_post_id),
      },
      ip_address: ip,
    });
    await AuditLog.bulkCreate(audits, { transaction });
    await notify(notices, transaction);

    return {
      user,
      body: {
        user_id: userId,
        status: "SUSPENDED" as const,
        until,
        cancelled_reservations: cancelledReservations.length,
        cancelled_posts: cancelledPosts.length,
        notified: notices.length,
      },
    };
  });

  forgetAccount(userId);
  await emailUser(result.user.email, "Your NeighborBite account has been suspended", [
    `Hi ${result.user.display_name},`,
    `Your NeighborBite account has been suspended ${suspensionSpan(until)}.`,
    `Reason: ${REASON_TEXT[input.reason]}.`,
    "Any active reservations and open food posts on your account were cancelled.",
    "If you think this is a mistake, reply to this email.",
  ]);
  return result.body;
}

/** POST /api/admin/users/:id/reactivate */
export async function reactivateUser(adminId: number, userId: number, note: string | null, ip: string | null) {
  const user = await sequelize.transaction(async (transaction) => {
    const found = await User.findByPk(userId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!found || found.status === "DELETED") throw new AppError(404, "User not found", "NOT_FOUND");
    if (found.status !== "SUSPENDED") throw new AppError(409, "This user isn't suspended", "NOT_SUSPENDED");

    await found.update({ status: "ACTIVE" }, { transaction });
    await UserSuspension.update(
      { lifted_at: new Date(), lifted_by: adminId },
      { where: { user_id: userId, lifted_at: null }, transaction },
    );
    await AuditLog.create(
      { actor_user_id: adminId, action: "USER_REACTIVATED", entity_type: "user", entity_id: userId, details: { note }, ip_address: ip },
      { transaction },
    );
    await Notification.create(
      {
        user_id: userId,
        type: "ACCOUNT_REACTIVATED",
        title: "Your account is active again",
        message: "The NeighborBite team has lifted the suspension on your account.",
      },
      { transaction },
    );
    return found;
  });

  forgetAccount(userId);
  await emailUser(user.email, "Your NeighborBite account is active again", [
    `Hi ${user.display_name},`,
    "The suspension on your NeighborBite account has been lifted, and you can log in again.",
  ]);
  return { user_id: userId, status: "ACTIVE" as const };
}

/** POST /api/admin/users/:id/warn: a message to the user, without suspending. */
export async function warnUser(adminId: number, userId: number, message: string, note: string | null, ip: string | null) {
  const user = await User.findByPk(userId);
  if (!user || user.status === "DELETED") throw new AppError(404, "User not found", "NOT_FOUND");
  if (user.role === "ADMIN") throw new AppError(409, "Admins can't be warned", "IS_ADMIN");

  await sequelize.transaction(async (transaction) => {
    await Notification.create(
      { user_id: userId, type: "ACCOUNT_WARNING", title: "A message from the NeighborBite team", message },
      { transaction },
    );
    await AuditLog.create(
      { actor_user_id: adminId, action: "USER_WARNED", entity_type: "user", entity_id: userId, details: { message, note }, ip_address: ip },
      { transaction },
    );
  });

  await emailUser(user.email, "A message from the NeighborBite team", [`Hi ${user.display_name},`, message]);
  return { user_id: userId, warned: true };
}

/**
 * Ends suspensions whose time is up: the account is active again. Run by the
 * expiry job every minute, and at login so nobody waits for the job.
 */
export async function liftExpiredSuspensions(userId?: number) {
  const due = await UserSuspension.findAll({
    where: { lifted_at: null, until: { [Op.lte]: new Date() }, ...(userId ? { user_id: userId } : {}) },
    attributes: ["user_suspension_id", "user_id"],
    limit: 200,
  });

  let lifted = 0;
  for (const row of due) {
    const done = await sequelize.transaction(async (transaction) => {
      const suspension = await UserSuspension.findByPk(row.user_suspension_id, { lock: transaction.LOCK.UPDATE, transaction });
      // Someone else (another server, or an admin) got there first.
      if (!suspension || suspension.lifted_at) return false;
      await suspension.update({ lifted_at: new Date() }, { transaction });

      // Only lift the account if no other suspension is still running.
      const other = await UserSuspension.count({ where: { user_id: row.user_id, lifted_at: null }, transaction });
      const user = await User.findByPk(row.user_id, { lock: transaction.LOCK.UPDATE, transaction });
      if (other > 0 || user?.status !== "SUSPENDED") return true;

      await user.update({ status: "ACTIVE" }, { transaction });
      await AuditLog.create(
        {
          actor_user_id: null,
          action: "USER_SUSPENSION_ENDED",
          entity_type: "user",
          entity_id: row.user_id,
          details: { user_suspension_id: row.user_suspension_id },
        },
        { transaction },
      );
      return true;
    });
    if (done) {
      lifted += 1;
      forgetAccount(row.user_id);
    }
  }
  return lifted;
}

/** For the login message: until when the account stays suspended (null = permanent). */
export async function suspendedUntil(userId: number) {
  return (await currentSuspension(userId))?.until ?? null;
}
