import type { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { AppError } from "../../../middleware/error_handler";
import {
  listWaitingPickups,
  verifyCollection,
  type VerifyInput,
} from "../../../services/public/collections/collection.service";

function readVerifyInput(body: unknown): VerifyInput {
  const { method, otp, token } = (body ?? {}) as Record<string, unknown>;
  if (method === "OTP") {
    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      throw new AppError(400, "Enter the 6-digit code", "BAD_OTP");
    }
    return { method, otp };
  }
  if (method === "QR") {
    if (typeof token !== "string" || token.length === 0 || token.length > 2000) {
      throw new AppError(400, "QR code not recognised.", "INVALID_CODE");
    }
    return { method, token: token.trim() };
  }
  throw new AppError(400, "method must be OTP or QR");
}

// GET /api/collections/pending
export const listPending = async (req: AuthenticatedRequest, res: Response) => {
  res.json({ data: await listWaitingPickups(req.user!.id) });
};

// POST /api/collections/verify  {method:'OTP', otp} or {method:'QR', token}
export const verify = async (req: AuthenticatedRequest, res: Response) => {
  const input = readVerifyInput(req.body);
  try {
    const data = await verifyCollection(req.user!.id, input);
    res.json({ message: "Pickup verified", data });
  } catch (error) {
    // Tell the provider how many tries are left before the 5-minute lock.
    const remaining = (req as Request & { rateLimit?: { remaining: number } }).rateLimit?.remaining;
    if (error instanceof AppError && error.code === "INVALID_CODE") {
      res.locals.wrongCode = true;
      if (remaining === undefined) throw error;
      throw new AppError(error.status, error.message, error.code, { attempts_left: remaining });
    }
    throw error;
  }
};
