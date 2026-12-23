import { createHash, createHmac, randomBytes, randomInt } from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../../../config/env";

// Pickup codes: a 6-digit OTP the receiver reads out, and a QR code the
// provider scans. Both are kept only as hashes in the reservations table.
//
// Each has its own key, derived from the access-token secret, so a QR token
// can never be used as a login token (or the reverse), and a leaked database
// alone is not enough to work out an OTP.
const QR_KEY = createHash("sha256").update(`pickup-qr:${env.jwtAccessSecret}`).digest();
const OTP_KEY = createHash("sha256").update(`pickup-otp:${env.jwtAccessSecret}`).digest();

export function sha256(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * A keyed hash (HMAC) of the OTP. Unlike bcrypt it gives the same result every
 * time, so the provider's verify call can find the reservation with a plain
 * `WHERE otp_hash = ?` instead of trying every active reservation.
 */
export function hashOtp(otp: string) {
  return createHmac("sha256", OTP_KEY).update(otp).digest("hex");
}

export function newOtp() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function newNonce() {
  return randomBytes(16).toString("hex");
}

export function signQrToken(reservationId: number, nonce: string, validUntil: Date) {
  return jwt.sign({ typ: "pickup", rid: reservationId, nonce }, QR_KEY, {
    algorithm: "HS256",
    expiresIn: Math.max(60, Math.ceil((validUntil.getTime() - Date.now()) / 1000)),
  });
}

/**
 * Checks the signature and returns what the QR holds, or null when it is not
 * one of our pickup tokens. An expired token is still read: the reservation's
 * own status then explains why it can't be used.
 */
export function readQrToken(token: string): { reservationId: number; nonce: string } | null {
  try {
    const claims = jwt.verify(token, QR_KEY, { algorithms: ["HS256"], ignoreExpiration: true });
    if (
      typeof claims !== "object" ||
      claims.typ !== "pickup" ||
      !Number.isInteger(claims.rid) ||
      typeof claims.nonce !== "string"
    ) {
      return null;
    }
    return { reservationId: claims.rid as number, nonce: claims.nonce };
  } catch {
    return null;
  }
}
