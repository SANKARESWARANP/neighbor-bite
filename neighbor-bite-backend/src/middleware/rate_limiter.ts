import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { RedisOrMemoryStore } from "../config/redis/rate_limit_store";
import { setting } from "../services/public/settings/settings.service";

const MINUTE = 60 * 1000;

const tooManyRequests = (message: string) => ({
  standardHeaders: "draft-8" as const,
  legacyHeaders: false,
  message: { message },
});

const emailOrIp = (req: Request) => {
  const email = req.body?.email;
  if (typeof email === "string" && email.trim()) {
    return `email:${email.trim().toLowerCase()}`;
  }
  return ipKeyGenerator(req.ip ?? "");
};

const userOrIp = (req: Request) => {
  const userId = (req as Request & { user?: { id: number } }).user?.id;
  return userId ? `user:${userId}` : ipKeyGenerator(req.ip ?? "");
};

// Limits read from setting() can be changed by an admin at /admin/settings.
export const apiLimiter = rateLimit({
  windowMs: 15 * MINUTE,
  limit: () => setting("security.api_per_15_min"),
  store: new RedisOrMemoryStore("rl:api:"),
  ...tooManyRequests("Too many requests, please try again later"),
});

export const authLimiter = rateLimit({
  windowMs: 15 * MINUTE,
  limit: 10,
  store: new RedisOrMemoryStore("rl:auth:"),
  ...tooManyRequests("Too many attempts, please try again in 15 minutes"),
});

export const emailLimiter = rateLimit({
  windowMs: 60 * MINUTE,
  limit: 3,
  keyGenerator: emailOrIp,
  store: new RedisOrMemoryStore("rl:email:"),
  ...tooManyRequests("Too many emails requested, please try again in an hour"),
});
// Emailed codes for logged-in users (e.g. account deletion), per user.
// Failed requests (wrong password, open posts...) don't count, so they never
// use up the emails.
export const userEmailLimiter = rateLimit({
  windowMs: 60 * MINUTE,
  limit: 3,
  keyGenerator: userOrIp,
  skipFailedRequests: true,
  store: new RedisOrMemoryStore("rl:user-email:"),
  ...tooManyRequests("Too many codes requested, please try again in an hour"),
});

// Reservation requests per user per hour. Off unless an admin sets a limit.
export const reserveLimiter = rateLimit({
  windowMs: 60 * MINUTE,
  limit: () => setting("reservations.per_hour"),
  skip: async () => (await setting("reservations.per_hour")) === 0,
  keyGenerator: userOrIp,
  store: new RedisOrMemoryStore("rl:reserve:"),
  ...tooManyRequests("You've made a lot of reservation requests. Please try again in an hour"),
});

// Pickup verification: 5 wrong codes (unless an admin changes it) per provider
// per 5 minutes, so a 6-digit OTP can't be guessed. Only a wrong code counts (the controller sets
// res.locals.wrongCode); a pickup, "already used", "cancelled" or a typo in
// the format gives the attempt back.
export const verifyLimiter = rateLimit({
  windowMs: 5 * MINUTE,
  limit: () => setting("reservations.verify_attempts"),
  keyGenerator: userOrIp,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.locals.wrongCode !== true,
  store: new RedisOrMemoryStore("rl:verify:"),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    message: "Too many wrong codes. Please wait 5 minutes before trying again.",
    code: "TOO_MANY_ATTEMPTS",
  },
});
