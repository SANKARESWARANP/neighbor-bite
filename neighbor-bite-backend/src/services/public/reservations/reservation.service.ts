import { createHash } from "crypto";
import { UniqueConstraintError } from "sequelize";
import type { Transaction } from "sequelize";
import { AuditLog, FoodPost, IdempotencyKey, Notification, Reservation, sequelize, User } from "../../../models";
import type { FoodPostStatus } from "../../../models";
import { AppError } from "../../../middleware/error_handler";
import { expireOverduePosts, expireOverdueReservations } from "../expiry/expiry.service";

const RESERVABLE_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED"];
const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export interface ReservationResult {
  status: number;
  body: {
    message: string;
    data: {
      reservation: {
        reservation_id: number;
        food_post_id: number;
        quantity: number;
        status: string;
        expires_at: Date;
        created_at: Date;
      };
      available_quantity: number;
      post_status: FoodPostStatus;
    };
  };
}

// Status after the quantities change. Only open posts are recomputed;
// a cancelled or expired post keeps its status.
export function nextPostStatus(post: FoodPost): FoodPostStatus {
  if (!OPEN_STATUSES.includes(post.status)) return post.status;
  // Everything has been picked up: nothing left to reserve or collect.
  if (post.available_quantity === 0 && post.reserved_quantity === 0) return "COMPLETED";
  if (post.available_quantity === 0) return "FULLY_RESERVED";
  if (post.reserved_quantity === 0 && post.collected_quantity === 0) return "AVAILABLE";
  return "PARTIALLY_RESERVED";
}

function hashRequest(foodPostId: number, quantity: number) {
  return createHash("sha256").update(`reserve:${foodPostId}:${quantity}`).digest("hex");
}

// Sending the same idempotency key again returns the first answer instead of
// reserving twice (a double click, or a retry after a dropped connection).
async function findReplay(
  userId: number,
  key: string,
  requestHash: string,
  transaction: Transaction,
): Promise<ReservationResult | null> {
  const saved = await IdempotencyKey.findOne({
    where: { user_id: userId, idempotency_key: key },
    lock: transaction.LOCK.UPDATE,
    transaction,
  });
  if (!saved || saved.expires_at.getTime() < Date.now()) {
    if (saved) await saved.destroy({ transaction });
    return null;
  }
  if (saved.request_hash !== requestHash) {
    throw new AppError(422, "This request key was already used for a different request", "KEY_REUSED");
  }
  return { status: saved.response_status ?? 201, body: saved.response_body as ReservationResult["body"] };
}

// POST /api/foods/:id/reservations
// The post row is locked (SELECT … FOR UPDATE), so two people can never take
// the same last portion.
export async function reserveFood(
  receiverId: number,
  foodPostId: number,
  quantity: number,
  idempotencyKey: string | null,
): Promise<ReservationResult> {
  const requestHash = hashRequest(foodPostId, quantity);

  try {
    return await sequelize.transaction(async (transaction) => {
      const post = await FoodPost.findByPk(foodPostId, { lock: transaction.LOCK.UPDATE, transaction });
      if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");

      // Checked after the lock, so a retry waits for the first request to finish.
      if (idempotencyKey) {
        const replay = await findReplay(receiverId, idempotencyKey, requestHash, transaction);
        if (replay) return replay;
      }

      if (post.owner_id === receiverId) {
        throw new AppError(403, "You can't reserve your own food", "OWN_POST");
      }

      const [owner, receiver] = await Promise.all([
        User.findByPk(post.owner_id, { attributes: ["status"], transaction }),
        User.findByPk(receiverId, { attributes: ["status"], transaction }),
      ]);
      if (receiver?.status !== "ACTIVE") {
        throw new AppError(403, "Your account can't reserve food right now", "ACCOUNT_INACTIVE");
      }
      if (owner?.status !== "ACTIVE" || !RESERVABLE_STATUSES.includes(post.status) || post.moderation) {
        throw new AppError(409, "This food is no longer available", "NOT_AVAILABLE", {
          available_quantity: 0,
        });
      }
      if (post.available_until.getTime() <= Date.now()) {
        throw new AppError(409, "The collection time for this food is over", "EXPIRED", {
          available_quantity: 0,
        });
      }

      const existing = await Reservation.findOne({
        where: { food_post_id: foodPostId, receiver_id: receiverId, status: "ACTIVE" },
        transaction,
      });
      if (existing) {
        throw new AppError(409, "You already have a reservation for this food", "ALREADY_RESERVED");
      }

      if (quantity > post.available_quantity) {
        const left = post.available_quantity;
        throw new AppError(
          409,
          left === 0 ? "Someone just reserved the last of this food" : `Only ${left} ${post.quantity_unit} left`,
          "NOT_ENOUGH_LEFT",
          { available_quantity: left },
        );
      }

      post.available_quantity -= quantity;
      post.reserved_quantity += quantity;
      post.status = nextPostStatus(post);
      await post.save({ transaction });

      const reservation = await Reservation.create(
        {
          food_post_id: foodPostId,
          receiver_id: receiverId,
          quantity,
          status: "ACTIVE",
          // Pickup codes (OTP / QR) are issued by the pickup step, not here.
          expires_at: post.available_until,
        },
        { transaction },
      );

      const result: ReservationResult = {
        status: 201,
        body: {
          message: "Food reserved",
          data: {
            reservation: {
              reservation_id: reservation.reservation_id,
              food_post_id: foodPostId,
              quantity,
              status: reservation.status,
              expires_at: reservation.expires_at,
              created_at: reservation.created_at,
            },
            available_quantity: post.available_quantity,
            post_status: post.status,
          },
        },
      };

      if (idempotencyKey) {
        await IdempotencyKey.create(
          {
            user_id: receiverId,
            idempotency_key: idempotencyKey,
            request_hash: requestHash,
            response_status: result.status,
            response_body: result.body,
            expires_at: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
          },
          { transaction },
        );
      }

      return result;
    });
  } catch (error) {
    // Two requests with the same key for different posts raced; the first one won.
    if (error instanceof UniqueConstraintError && idempotencyKey) {
      throw new AppError(409, "This request is already being processed", "IN_PROGRESS");
    }
    throw error;
  }
}

// POST /api/reservations/:id/cancel, by the person who reserved or by the post's provider.
// While the post is still open, the quantity goes back so someone else can reserve it.
export const CANCEL_REASONS = ["CANT_MAKE_IT", "FOUND_ELSEWHERE", "BY_MISTAKE", "OTHER"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];
export const PROVIDER_CANCEL_REASONS = ["RECEIVER_LATE", "FOOD_UNAVAILABLE", "QUANTITY_TOO_LARGE", "OTHER"] as const;
export type ProviderCancelReason = (typeof PROVIDER_CANCEL_REASONS)[number];

const PROVIDER_REASON_TEXT: Record<ProviderCancelReason, string> = {
  RECEIVER_LATE: "You didn't arrive in time",
  FOOD_UNAVAILABLE: "The food is no longer available",
  QUANTITY_TOO_LARGE: "The quantity requested was too large",
  OTHER: "",
};

export interface CancelInput {
  /** Receiver: optional, one of CANCEL_REASONS. Provider: required, one of PROVIDER_CANCEL_REASONS. */
  reason: string | null;
  /** Provider only: an optional note for the receiver. */
  message: string | null;
}

export async function cancelReservation(
  userId: number,
  reservationId: number,
  input: CancelInput = { reason: null, message: null },
) {
  const found = await Reservation.findByPk(reservationId, {
    attributes: ["food_post_id", "receiver_id"],
    include: [{ model: FoodPost, as: "food_post", attributes: ["owner_id"] }],
  });
  const by = !found
    ? null
    : found.receiver_id === userId
      ? ("receiver" as const)
      : found.food_post?.owner_id === userId
        ? ("provider" as const)
        : null;
  if (!found || !by) throw new AppError(404, "Reservation not found", "NOT_FOUND");

  const { reason } = input;
  if (by === "receiver" && reason !== null && !(CANCEL_REASONS as readonly string[]).includes(reason)) {
    throw new AppError(400, `reason must be one of: ${CANCEL_REASONS.join(", ")}`);
  }
  if (by === "provider" && (reason === null || !(PROVIDER_CANCEL_REASONS as readonly string[]).includes(reason))) {
    throw new AppError(400, `reason is required, one of: ${PROVIDER_CANCEL_REASONS.join(", ")}`);
  }
  const message = by === "provider" ? input.message : null;

  // A reservation past its deadline becomes EXPIRED here, so it's refused below.
  await expireOverdueReservations({ reservation_id: reservationId });

  return sequelize.transaction(async (transaction) => {
    // Lock the post first, in the same order as reserveFood, to avoid deadlocks.
    const post = await FoodPost.findByPk(found.food_post_id, { lock: transaction.LOCK.UPDATE, transaction });
    const reservation = await Reservation.findByPk(reservationId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!post || !reservation) throw new AppError(404, "Reservation not found", "NOT_FOUND");

    if (reservation.status !== "ACTIVE") {
      throw new AppError(409, "Only an active reservation can be cancelled", "NOT_ACTIVE");
    }

    reservation.status = by === "receiver" ? "CANCELLED_BY_RECEIVER" : "CANCELLED_BY_PROVIDER";
    // The pickup code stops working.
    reservation.otp_hash = null;
    reservation.qr_nonce_hash = null;
    await reservation.save({ transaction });

    // A closed post no longer takes reservations, so nothing goes back to available.
    if (OPEN_STATUSES.includes(post.status)) post.available_quantity += reservation.quantity;
    post.reserved_quantity = Math.max(0, post.reserved_quantity - reservation.quantity);
    post.status = nextPostStatus(post);
    await post.save({ transaction });

    await AuditLog.create(
      {
        actor_user_id: userId,
        action: "RESERVATION_CANCELLED",
        entity_type: "reservation",
        entity_id: reservation.reservation_id,
        details: {
          by,
          reason,
          message,
          quantity: reservation.quantity,
          food_post_id: post.food_post_id,
          receiver_id: reservation.receiver_id,
        },
      },
      { transaction },
    );

    // Saved now; the Notifications screen and live alerts come in a later phase.
    if (by === "provider") {
      const why = PROVIDER_REASON_TEXT[reason as ProviderCancelReason];
      await Notification.create(
        {
          user_id: reservation.receiver_id,
          type: "RESERVATION_CANCELLED_BY_PROVIDER",
          title: "Your reservation was cancelled",
          message: [
            `The provider cancelled your reservation of ${reservation.quantity} ${post.quantity_unit} of ${post.title}.`,
            why && `Reason: ${why}.`,
            message && `Message: "${message}"`,
          ]
            .filter(Boolean)
            .join(" "),
          related_food_post_id: post.food_post_id,
          related_reservation_id: reservation.reservation_id,
        },
        { transaction },
      );
    }

    return {
      reservation_id: reservation.reservation_id,
      status: reservation.status,
      available_quantity: post.available_quantity,
      post_status: post.status,
    };
  });
}

// POST /api/foods/:id/cancel (the post's owner only).
// The post stops taking reservations, every active reservation on it becomes
// CANCELLED_BY_POST, and those receivers are notified. Collected food and all
// history are kept; nothing is deleted.
export const POST_CANCEL_REASONS = ["FOOD_UNAVAILABLE", "QUALITY_CONCERN", "POSTED_BY_MISTAKE", "OTHER"] as const;
export type PostCancelReason = (typeof POST_CANCEL_REASONS)[number];

const POST_REASON_TEXT: Record<PostCancelReason, string> = {
  FOOD_UNAVAILABLE: "The food is no longer available",
  QUALITY_CONCERN: "A food quality or safety concern",
  POSTED_BY_MISTAKE: "It was posted by mistake",
  OTHER: "",
};

export async function cancelFoodPost(
  ownerId: number,
  foodPostId: number,
  input: { reason: PostCancelReason; message: string | null },
) {
  // A post past its deadline becomes EXPIRED here, so it's refused below.
  await expireOverduePosts({ food_post_id: foodPostId, owner_id: ownerId });

  return sequelize.transaction(async (transaction) => {
    // Post first, then its reservations: the same lock order as reserve, cancel and verify.
    const post = await FoodPost.findOne({
      where: { food_post_id: foodPostId, owner_id: ownerId },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    // Someone else's post looks the same as a missing one.
    if (!post) throw new AppError(404, "Food post not found", "NOT_FOUND");
    if (!OPEN_STATUSES.includes(post.status)) {
      throw new AppError(409, "This post is already closed", "NOT_OPEN");
    }

    const active = await Reservation.findAll({
      where: { food_post_id: foodPostId, status: "ACTIVE" },
      attributes: ["reservation_id", "receiver_id", "quantity"],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });

    if (active.length > 0) {
      await Reservation.update(
        // The pickup codes stop working.
        { status: "CANCELLED_BY_POST", otp_hash: null, qr_nonce_hash: null },
        { where: { reservation_id: active.map((r) => r.reservation_id) }, transaction },
      );
    }

    const released = active.reduce((sum, r) => sum + r.quantity, 0);
    post.status = "CANCELLED";
    // Available stays as it is: the post no longer takes reservations anyway.
    post.reserved_quantity = 0;
    await post.save({ transaction });

    await AuditLog.create(
      {
        actor_user_id: ownerId,
        action: "FOOD_POST_CANCELLED",
        entity_type: "food_post",
        entity_id: post.food_post_id,
        details: {
          reason: input.reason,
          message: input.message,
          cancelled_reservations: active.length,
          released_quantity: released,
          reservation_ids: active.map((r) => r.reservation_id),
        },
      },
      { transaction },
    );

    // Saved now; the Notifications screen and live alerts come in a later phase.
    if (active.length > 0) {
      const why = POST_REASON_TEXT[input.reason];
      await Notification.bulkCreate(
        active.map((r) => ({
          user_id: r.receiver_id,
          type: "FOOD_POST_CANCELLED",
          title: "A food post you reserved was cancelled",
          message: [
            `The provider cancelled ${post.title}, so your reservation of ${r.quantity} ${post.quantity_unit} was cancelled too.`,
            why && `Reason: ${why}.`,
            input.message && `Message: "${input.message}"`,
          ]
            .filter(Boolean)
            .join(" "),
          related_food_post_id: post.food_post_id,
          related_reservation_id: r.reservation_id,
        })),
        { transaction },
      );
    }

    return {
      food_post_id: post.food_post_id,
      status: post.status,
      cancelled_reservations: active.length,
      released_quantity: released,
    };
  });
}
