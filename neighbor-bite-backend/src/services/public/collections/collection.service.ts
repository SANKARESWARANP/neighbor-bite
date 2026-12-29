import { Op } from "sequelize";
import { AuditLog, FoodPost, Reservation, sequelize, User } from "../../../models";
import type { ReservationStatus, VerifiedMethod } from "../../../models";
import { AppError } from "../../../middleware/error_handler";
import { expireOverdueReservations } from "../expiry/expiry.service";
import { notify } from "../notifications/notify.service";
import { hashOtp, readQrToken, sha256 } from "../reservations/pickup_credentials";
import { nextPostStatus } from "../reservations/reservation.service";

export type VerifyInput = { method: "OTP"; otp: string } | { method: "QR"; token: string };

const DEAD_STATUSES: ReservationStatus[] = [
  "EXPIRED",
  "CANCELLED_BY_RECEIVER",
  "CANCELLED_BY_PROVIDER",
  "CANCELLED_BY_POST",
  "CANCELLED_BY_ADMIN",
];

// One answer for "no such code", "a code for someone else's post" and "an old
// QR code", so a wrong guess tells the caller nothing. These count as failed
// attempts (see verifyLimiter).
function notRecognised(method: VerifiedMethod) {
  return new AppError(
    400,
    method === "OTP"
      ? "Code not recognised. Check the digits and try again."
      : "QR code not recognised. Ask the receiver to refresh their code, or type their 6-digit OTP instead.",
    "INVALID_CODE",
  );
}

function cannotVerify() {
  return new AppError(409, "Can't verify. This reservation was cancelled or has expired.", "NOT_ACTIVE");
}

// The code belongs to the caller's own post, so it's fine to say who used it and when.
async function alreadyUsed(reservationId: number) {
  const done = await Reservation.findByPk(reservationId, {
    attributes: ["reservation_id", "quantity", "verified_at", "verified_method"],
    include: [
      { model: User, as: "receiver", attributes: ["display_name"] },
      { model: FoodPost, as: "food_post", attributes: ["title", "quantity_unit"] },
    ],
  });
  return new AppError(409, "This code was already used.", "ALREADY_USED", {
    reservation_id: reservationId,
    verified_at: done?.verified_at ?? null,
    verified_method: done?.verified_method ?? null,
    receiver_name: done?.receiver?.display_name ?? null,
    quantity: done?.quantity ?? null,
    quantity_unit: done?.food_post?.quantity_unit ?? null,
  });
}

// Only the caller's own posts are searched.
async function findByOtp(providerId: number, otp: string) {
  const matches = await Reservation.findAll({
    where: { otp_hash: hashOtp(otp), status: ["ACTIVE", "COMPLETED"] },
    include: [{ model: FoodPost, as: "food_post", attributes: [], where: { owner_id: providerId }, required: true }],
    attributes: ["reservation_id", "status"],
    order: [["reservation_id", "DESC"]],
  });

  const live = matches.filter((row) => row.status === "ACTIVE");
  // Can't happen for codes issued now (a new OTP never repeats a live one of
  // the same provider), but never guess which pickup was meant.
  if (live.length > 1) {
    throw new AppError(409, "This code matches more than one pickup. Scan their QR code instead.", "AMBIGUOUS");
  }
  if (live.length === 1) return live[0].reservation_id;
  if (matches.length > 0) throw await alreadyUsed(matches[0].reservation_id);
  throw notRecognised("OTP");
}

async function findByQr(providerId: number, token: string) {
  const claims = readQrToken(token);
  if (!claims) throw notRecognised("QR");

  const reservation = await Reservation.findByPk(claims.reservationId, {
    attributes: ["reservation_id", "status", "qr_nonce_hash"],
    include: [{ model: FoodPost, as: "food_post", attributes: ["owner_id"] }],
  });
  if (!reservation || reservation.food_post?.owner_id !== providerId) throw notRecognised("QR");

  // The token is genuine and the post is the caller's, so say what happened.
  if (reservation.status === "COMPLETED") throw await alreadyUsed(reservation.reservation_id);
  if (DEAD_STATUSES.includes(reservation.status)) throw cannotVerify();
  // A QR code the receiver has since replaced with a new one.
  if (reservation.qr_nonce_hash !== sha256(claims.nonce)) throw notRecognised("QR");
  return reservation.reservation_id;
}

// GET /api/collections/pending
// Reservations on the caller's posts that are still waiting to be picked up.
export async function listWaitingPickups(providerId: number) {
  const { count, rows } = await Reservation.findAndCountAll({
    where: { status: "ACTIVE", expires_at: { [Op.gt]: new Date() } },
    attributes: ["reservation_id", "quantity", "otp_hash", "created_at", "expires_at"],
    include: [
      {
        model: FoodPost,
        as: "food_post",
        attributes: ["food_post_id", "title", "quantity_unit"],
        where: { owner_id: providerId },
        required: true,
      },
      { model: User, as: "receiver", attributes: ["display_name", "avatar_url"] },
    ],
    // Most urgent first.
    order: [["expires_at", "ASC"], ["created_at", "ASC"]],
    limit: 50,
  });

  return {
    total: count,
    items: rows.map((row) => ({
      reservation_id: row.reservation_id,
      quantity: row.quantity,
      reserved_at: row.created_at,
      expires_at: row.expires_at,
      // The receiver hasn't opened their pickup code yet.
      has_code: row.otp_hash !== null,
      receiver: { display_name: row.receiver!.display_name, avatar_url: row.receiver!.avatar_url },
      food: {
        food_post_id: row.food_post!.food_post_id,
        title: row.food_post!.title,
        quantity_unit: row.food_post!.quantity_unit,
      },
    })),
  };
}

// POST /api/collections/verify  {method:'OTP', otp} or {method:'QR', token}
// Marks the reservation COMPLETED and moves its quantity from reserved to collected.
export async function verifyCollection(providerId: number, input: VerifyInput) {
  const reservationId =
    input.method === "OTP" ? await findByOtp(providerId, input.otp) : await findByQr(providerId, input.token);

  // A reservation past its deadline becomes EXPIRED here, so it's refused below.
  await expireOverdueReservations({ reservation_id: reservationId });

  const found = await Reservation.findByPk(reservationId, { attributes: ["food_post_id"] });
  if (!found) throw notRecognised(input.method);

  const result = await sequelize.transaction(async (transaction) => {
    // Post first, then the reservation: the same order as reserve and cancel,
    // so they can't deadlock.
    const post = await FoodPost.findByPk(found.food_post_id, { lock: transaction.LOCK.UPDATE, transaction });
    const reservation = await Reservation.findByPk(reservationId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!post || !reservation || post.owner_id !== providerId) throw notRecognised(input.method);

    // Checked again under the lock: two scans of the same code at once only
    // complete it once, and a code replaced in the meantime no longer works.
    if (reservation.status === "COMPLETED") return { used: true as const };
    if (reservation.status !== "ACTIVE" || reservation.expires_at.getTime() <= Date.now()) throw cannotVerify();

    const credentialOk =
      input.method === "OTP"
        ? reservation.otp_hash === hashOtp(input.otp)
        : reservation.qr_nonce_hash === sha256(readQrToken(input.token)!.nonce);
    if (!credentialOk) throw notRecognised(input.method);

    const now = new Date();
    reservation.status = "COMPLETED";
    reservation.verified_method = input.method;
    reservation.verified_at = now;
    // The hashes are kept (marked used) so the same code later says
    // "already used" instead of "not recognised".
    reservation.credential_used_at = now;
    await reservation.save({ transaction });

    post.reserved_quantity = Math.max(0, post.reserved_quantity - reservation.quantity);
    post.collected_quantity += reservation.quantity;
    post.status = nextPostStatus(post);
    await post.save({ transaction });

    await AuditLog.create(
      {
        actor_user_id: providerId,
        action: "RESERVATION_COMPLETED",
        entity_type: "reservation",
        entity_id: reservation.reservation_id,
        details: {
          method: input.method,
          quantity: reservation.quantity,
          food_post_id: post.food_post_id,
          receiver_id: reservation.receiver_id,
        },
      },
      { transaction },
    );

    const receiver = await User.findByPk(reservation.receiver_id, { attributes: ["display_name"], transaction });
    const receiverName = receiver?.display_name ?? "Receiver";
    const what = `${reservation.quantity} ${post.quantity_unit} of ${post.title}`;
    const about = {
      related_food_post_id: post.food_post_id,
      related_reservation_id: reservation.reservation_id,
    };
    await notify(
      [
        {
          user_id: reservation.receiver_id,
          type: "COLLECTION_COMPLETED",
          title: "Pickup complete",
          message: `You collected ${what}. You can now leave a review.`,
          ...about,
        },
        {
          user_id: providerId,
          type: "COLLECTION_VERIFIED",
          title: "Pickup verified",
          message: `${receiverName} collected ${what} (${input.method === "OTP" ? "OTP" : "QR code"} verified).`,
          ...about,
        },
      ],
      transaction,
    );

    return {
      used: false as const,
      data: {
        reservation_id: reservation.reservation_id,
        quantity: reservation.quantity,
        verified_method: reservation.verified_method,
        verified_at: reservation.verified_at,
        receiver: { display_name: receiverName },
        food: { food_post_id: post.food_post_id, title: post.title, quantity_unit: post.quantity_unit },
        post: {
          status: post.status,
          total_quantity: post.total_quantity,
          available_quantity: post.available_quantity,
          reserved_quantity: post.reserved_quantity,
          collected_quantity: post.collected_quantity,
        },
      },
    };
  });

  // Lost the race to a second scan of the same code: report it like any reused code.
  if (result.used) throw await alreadyUsed(reservationId);

  return result.data;
}
