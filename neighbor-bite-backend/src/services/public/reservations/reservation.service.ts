import { createHash } from "crypto";
import { UniqueConstraintError } from "sequelize";
import type { Transaction } from "sequelize";
import { AuditLog, FoodPost, IdempotencyKey, Reservation, sequelize, User } from "../../../models";
import type { FoodPostStatus } from "../../../models";
import { AppError } from "../../../middleware/error_handler";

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
      if (owner?.status !== "ACTIVE" || !RESERVABLE_STATUSES.includes(post.status)) {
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

// POST /api/reservations/:id/cancel (by the person who reserved).
// The quantity goes back to the post so someone else can reserve it.
export const CANCEL_REASONS = ["CANT_MAKE_IT", "FOUND_ELSEWHERE", "BY_MISTAKE", "OTHER"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export async function cancelReservation(
  receiverId: number,
  reservationId: number,
  reason: CancelReason | null = null,
) {
  const found = await Reservation.findOne({
    where: { reservation_id: reservationId, receiver_id: receiverId },
    attributes: ["food_post_id"],
  });
  if (!found) throw new AppError(404, "Reservation not found", "NOT_FOUND");

  return sequelize.transaction(async (transaction) => {
    // Lock the post first, in the same order as reserveFood, to avoid deadlocks.
    const post = await FoodPost.findByPk(found.food_post_id, { lock: transaction.LOCK.UPDATE, transaction });
    const reservation = await Reservation.findByPk(reservationId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!post || !reservation) throw new AppError(404, "Reservation not found", "NOT_FOUND");

    if (reservation.status !== "ACTIVE") {
      throw new AppError(409, "Only an active reservation can be cancelled", "NOT_ACTIVE");
    }

    reservation.status = "CANCELLED_BY_RECEIVER";
    // The pickup code stops working.
    reservation.otp_hash = null;
    reservation.qr_nonce_hash = null;
    await reservation.save({ transaction });

    post.available_quantity += reservation.quantity;
    post.reserved_quantity = Math.max(0, post.reserved_quantity - reservation.quantity);
    post.status = nextPostStatus(post);
    await post.save({ transaction });

    await AuditLog.create(
      {
        actor_user_id: receiverId,
        action: "RESERVATION_CANCELLED",
        entity_type: "reservation",
        entity_id: reservation.reservation_id,
        details: { by: "receiver", reason, quantity: reservation.quantity, food_post_id: post.food_post_id },
      },
      { transaction },
    );

    return {
      reservation_id: reservation.reservation_id,
      status: reservation.status,
      available_quantity: post.available_quantity,
      post_status: post.status,
    };
  });
}
