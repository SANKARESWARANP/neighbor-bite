import QRCode from "qrcode";
import { col, fn, Op } from "sequelize";
import type { WhereOptions } from "sequelize";
import {
  Address,
  Allergen,
  FoodCategory,
  FoodImage,
  FoodPost,
  Reservation,
  Review,
  User,
} from "../../../models";
import type { ReservationStatus } from "../../../models";
import { AppError } from "../../../middleware/error_handler";
import { hashOtp, newNonce, newOtp, sha256, signQrToken } from "./pickup_credentials";

/** The tabs on My reservations and the statuses each one shows. */
export const RESERVATION_TABS = {
  active: ["ACTIVE"],
  completed: ["COMPLETED"],
  cancelled: ["CANCELLED_BY_RECEIVER", "CANCELLED_BY_PROVIDER", "CANCELLED_BY_POST"],
  expired: ["EXPIRED"],
} satisfies Record<string, ReservationStatus[]>;
export type ReservationTab = keyof typeof RESERVATION_TABS;

// The exact pickup address is shown while the reservation is live or done.
const EXACT_ADDRESS_STATUSES: ReservationStatus[] = ["ACTIVE", "COMPLETED"];

/**
 * There is no background job yet, so overdue reservations are marked EXPIRED
 * whenever they are read. Nothing is released: the post's deadline has passed too.
 */
export async function expireOverdue(where: WhereOptions) {
  await Reservation.update(
    { status: "EXPIRED", otp_hash: null, qr_nonce_hash: null },
    { where: { [Op.and]: [where, { status: "ACTIVE", expires_at: { [Op.lte]: new Date() } }] } },
  );
}

const postInclude = (withExtras: boolean) => ({
  model: FoodPost,
  as: "food_post",
  attributes: [
    "food_post_id",
    "owner_id",
    "title",
    "is_vegetarian",
    "quantity_unit",
    "status",
    "available_until",
    ...(withExtras
      ? ["prepared_at", "description", "total_quantity", "available_quantity", "reserved_quantity", "collected_quantity"]
      : []),
  ],
  include: [
    { model: User, as: "owner", attributes: ["user_id", "display_name", "avatar_url", "status"] },
    { model: Address, as: "pickup_address", attributes: ["label", "address_line", "city", "latitude", "longitude"] },
    ...(withExtras
      ? [
          { model: FoodCategory, as: "category", attributes: ["food_category_id", "name"] },
          { model: Allergen, as: "allergens", attributes: ["allergen_id", "name"], through: { attributes: [] } },
        ]
      : []),
  ],
});

async function coverImages(postIds: number[]) {
  if (postIds.length === 0) return new Map<number, string>();
  const images = await FoodImage.findAll({
    where: { food_post_id: postIds },
    attributes: ["food_post_id", "image_url", "sort_order"],
    order: [["sort_order", "ASC"]],
  });
  const covers = new Map<number, string>();
  for (const image of images) {
    if (!covers.has(image.food_post_id)) covers.set(image.food_post_id, image.image_url);
  }
  return covers;
}

function pickupFor(reservation: Reservation) {
  const address = reservation.food_post!.pickup_address!;
  if (EXACT_ADDRESS_STATUSES.includes(reservation.status)) {
    return {
      exact: true as const,
      label: address.label,
      address_line: address.address_line,
      city: address.city,
      latitude: Number(address.latitude),
      longitude: Number(address.longitude),
    };
  }
  return { exact: false as const, city: address.city };
}

function providerFor(owner: User) {
  const active = owner.status === "ACTIVE";
  return {
    user_id: owner.user_id,
    display_name: active ? owner.display_name : "Inactive user",
    avatar_url: active ? owner.avatar_url : null,
  };
}

function summary(reservation: Reservation, cover: string | null) {
  const post = reservation.food_post!;
  return {
    reservation_id: reservation.reservation_id,
    quantity: reservation.quantity,
    status: reservation.status,
    expires_at: reservation.expires_at,
    created_at: reservation.created_at,
    updated_at: reservation.updated_at,
    verified_at: reservation.verified_at,
    verified_method: reservation.verified_method,
    food: {
      food_post_id: post.food_post_id,
      title: post.title,
      is_vegetarian: post.is_vegetarian,
      quantity_unit: post.quantity_unit,
      status: post.status,
      cover_image_url: cover,
    },
    provider: providerFor(post.owner!),
    pickup: pickupFor(reservation),
  };
}

// GET /api/reservations/mine?tab=active|completed|cancelled|expired&page&limit
export async function listMyReservations(receiverId: number, tab: ReservationTab, page: number, limit: number) {
  await expireOverdue({ receiver_id: receiverId });

  const [{ count, rows }, statusCounts] = await Promise.all([
    Reservation.findAndCountAll({
      where: { receiver_id: receiverId, status: RESERVATION_TABS[tab] },
      include: [postInclude(false)],
      // Active: soonest deadline first. Others: most recent first.
      order:
        tab === "active"
          ? [["expires_at", "ASC"], ["reservation_id", "DESC"]]
          : [["updated_at", "DESC"], ["reservation_id", "DESC"]],
      limit,
      offset: (page - 1) * limit,
    }),
    Reservation.findAll({
      where: { receiver_id: receiverId },
      attributes: ["status", [fn("COUNT", col("reservation_id")), "count"]],
      group: ["status"],
      raw: true,
    }) as unknown as Promise<{ status: ReservationStatus; count: string | number }[]>,
  ]);

  const counts = Object.fromEntries(
    (Object.keys(RESERVATION_TABS) as ReservationTab[]).map((name) => [
      name,
      statusCounts
        .filter((row) => (RESERVATION_TABS[name] as ReservationStatus[]).includes(row.status))
        .reduce((sum, row) => sum + Number(row.count), 0),
    ]),
  ) as Record<ReservationTab, number>;

  const covers = await coverImages(rows.map((row) => row.food_post_id));
  return {
    items: rows.map((row) => summary(row, covers.get(row.food_post_id) ?? null)),
    tab,
    counts,
    page,
    limit,
    total: count,
    total_pages: Math.max(1, Math.ceil(count / limit)),
  };
}

// GET /api/reservations/:id (the person who reserved, or the post's provider)
export async function getReservation(viewerId: number, reservationId: number) {
  await expireOverdue({ reservation_id: reservationId });

  const reservation = await Reservation.findByPk(reservationId, {
    include: [postInclude(true), { model: User, as: "receiver", attributes: ["user_id", "display_name", "avatar_url"] }],
  });
  const post = reservation?.food_post;
  const isReceiver = reservation?.receiver_id === viewerId;
  const isProvider = post?.owner_id === viewerId;
  if (!reservation || !post || (!isReceiver && !isProvider)) {
    throw new AppError(404, "Reservation not found");
  }

  const [covers, rating] = await Promise.all([
    coverImages([post.food_post_id]),
    Review.findOne({
      where: { reviewee_id: post.owner_id },
      attributes: [
        [fn("AVG", col("rating")), "average"],
        [fn("COUNT", col("review_id")), "count"],
      ],
      raw: true,
    }) as unknown as Promise<{ average: string | number | null; count: string | number } | null>,
  ]);

  const base = summary(reservation, covers.get(post.food_post_id) ?? null);
  return {
    ...base,
    food: {
      ...base.food,
      prepared_at: post.prepared_at,
      available_until: post.available_until,
      category: post.category ? { food_category_id: post.category.food_category_id, name: post.category.name } : null,
      allergens: (post.allergens ?? []).map((a) => ({ allergen_id: a.allergen_id, name: a.name })),
      quantities: {
        total: post.total_quantity,
        available: post.available_quantity,
        reserved: post.reserved_quantity,
        collected: post.collected_quantity,
      },
    },
    provider: {
      ...base.provider,
      rating: rating?.average != null ? Math.round(Number(rating.average) * 10) / 10 : null,
      review_count: Number(rating?.count ?? 0),
    },
    receiver: isProvider ? { display_name: reservation.receiver!.display_name } : undefined,
    has_pickup_code: reservation.otp_hash !== null,
    viewer: {
      is_receiver: isReceiver,
      is_provider: isProvider,
      can_cancel: isReceiver && reservation.status === "ACTIVE",
      can_show_code: isReceiver && reservation.status === "ACTIVE",
    },
  };
}

async function otpInUse(reservation: Reservation, otp: string) {
  const clash = await Reservation.findOne({
    where: {
      otp_hash: hashOtp(otp),
      status: "ACTIVE",
      reservation_id: { [Op.ne]: reservation.reservation_id },
    },
    include: [
      {
        model: FoodPost,
        as: "food_post",
        attributes: [],
        where: { owner_id: reservation.food_post!.owner_id },
        required: true,
      },
    ],
    attributes: ["reservation_id"],
  });
  return clash !== null;
}

// POST /api/reservations/:id/pickup-code (the person who reserved only).
// Codes are stored only as hashes, so they can't be shown twice: every call
// makes a new OTP and QR and the previous ones stop working.
export async function issuePickupCode(receiverId: number, reservationId: number) {
  await expireOverdue({ reservation_id: reservationId });

  const reservation = await Reservation.findOne({
    where: { reservation_id: reservationId, receiver_id: receiverId },
    include: [{ model: FoodPost, as: "food_post", attributes: ["owner_id"] }],
  });
  if (!reservation) throw new AppError(404, "Reservation not found");
  if (reservation.status !== "ACTIVE") {
    throw new AppError(409, "A pickup code is only available for an active reservation", "NOT_ACTIVE");
  }

  // The provider finds the reservation by its OTP, so two live reservations
  // of the same provider must never share one. (1 in a million, but cheap to rule out.)
  let otp = newOtp();
  for (let attempt = 0; attempt < 10 && (await otpInUse(reservation, otp)); attempt++) {
    otp = newOtp();
  }

  const nonce = newNonce();
  const validUntil = reservation.expires_at;
  const qrToken = signQrToken(reservation.reservation_id, nonce, validUntil);

  reservation.otp_hash = hashOtp(otp);
  reservation.qr_nonce_hash = sha256(nonce);
  reservation.credential_used_at = null;
  await reservation.save();

  return {
    otp,
    qr_token: qrToken,
    qr_image: await QRCode.toDataURL(qrToken, { margin: 1, width: 240, errorCorrectionLevel: "M" }),
    valid_until: validUntil,
  };
}
