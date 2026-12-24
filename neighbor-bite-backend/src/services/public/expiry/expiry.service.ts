import { Op } from "sequelize";
import type { WhereOptions } from "sequelize";
import { AuditLog, FoodPost, Reservation, sequelize } from "../../../models";
import type { FoodPostStatus } from "../../../models";

// Everything that moves posts and reservations to EXPIRED. The expiry job runs
// these every minute for everything; pages also run them for the rows they are
// about to show, so nothing overdue is ever shown as open, even between runs.
//
// Rows are locked with SKIP LOCKED: a row that a reservation, cancel or pickup
// is changing right now is left for the next run instead of waiting for it.
// That also means two servers running the job at once never expire (or audit)
// the same row twice.

const OPEN_STATUSES: FoodPostStatus[] = ["AVAILABLE", "PARTIALLY_RESERVED", "FULLY_RESERVED"];

/** How many to handle per transaction, so one run never holds a long lock. */
const BATCH = 200;

/**
 * Active reservations past their deadline become EXPIRED and their pickup codes
 * stop working. Nothing is released: a reservation's deadline is its post's
 * deadline, so the post has closed too.
 */
export async function expireOverdueReservations(where: WhereOptions = {}) {
  let total = 0;
  for (;;) {
    const count = await sequelize.transaction(async (transaction) => {
      const overdue = await Reservation.findAll({
        where: { [Op.and]: [where, { status: "ACTIVE", expires_at: { [Op.lte]: new Date() } }] },
        attributes: ["reservation_id", "food_post_id", "receiver_id", "quantity"],
        limit: BATCH,
        lock: transaction.LOCK.UPDATE,
        skipLocked: true,
        transaction,
      });
      if (overdue.length === 0) return 0;

      await Reservation.update(
        { status: "EXPIRED", otp_hash: null, qr_nonce_hash: null },
        { where: { reservation_id: overdue.map((r) => r.reservation_id) }, transaction },
      );
      await AuditLog.bulkCreate(
        overdue.map((r) => ({
          actor_user_id: null,
          action: "RESERVATION_EXPIRED",
          entity_type: "reservation",
          entity_id: r.reservation_id,
          details: { quantity: r.quantity, food_post_id: r.food_post_id, receiver_id: r.receiver_id },
        })),
        { transaction },
      );
      return overdue.length;
    });
    total += count;
    if (count < BATCH) return total;
  }
}

/**
 * Open posts past their deadline become EXPIRED, together with their active
 * reservations. Quantities stay as they are, so an expired post still shows how
 * much was collected.
 */
export async function expireOverduePosts(where: WhereOptions = {}) {
  let total = 0;
  for (;;) {
    const count = await sequelize.transaction(async (transaction) => {
      // Posts first, then their reservations: the same lock order as reserve, cancel and verify.
      const overdue = await FoodPost.findAll({
        where: { [Op.and]: [where, { status: OPEN_STATUSES, available_until: { [Op.lte]: new Date() } }] },
        attributes: ["food_post_id", "status", "total_quantity", "reserved_quantity", "collected_quantity"],
        limit: BATCH,
        lock: transaction.LOCK.UPDATE,
        skipLocked: true,
        transaction,
      });
      if (overdue.length === 0) return 0;
      const ids = overdue.map((post) => post.food_post_id);

      const reservations = await Reservation.findAll({
        where: { food_post_id: ids, status: "ACTIVE" },
        attributes: ["reservation_id", "food_post_id", "receiver_id", "quantity"],
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (reservations.length > 0) {
        await Reservation.update(
          { status: "EXPIRED", otp_hash: null, qr_nonce_hash: null },
          { where: { reservation_id: reservations.map((r) => r.reservation_id) }, transaction },
        );
      }
      await FoodPost.update({ status: "EXPIRED" }, { where: { food_post_id: ids }, transaction });

      await AuditLog.bulkCreate(
        [
          ...overdue.map((post) => ({
            actor_user_id: null,
            action: "FOOD_POST_EXPIRED",
            entity_type: "food_post",
            entity_id: post.food_post_id,
            details: {
              previous_status: post.status,
              total: post.total_quantity,
              collected: post.collected_quantity,
              uncollected_reservations: reservations.filter((r) => r.food_post_id === post.food_post_id).length,
            },
          })),
          ...reservations.map((r) => ({
            actor_user_id: null,
            action: "RESERVATION_EXPIRED",
            entity_type: "reservation",
            entity_id: r.reservation_id,
            details: { quantity: r.quantity, food_post_id: r.food_post_id, receiver_id: r.receiver_id },
          })),
        ],
        { transaction },
      );
      return overdue.length;
    });
    total += count;
    if (count < BATCH) return total;
  }
}
