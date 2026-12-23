import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { RedisOrMemoryStore } from "../config/redis/rate_limit_store";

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

export const apiLimiter = rateLimit({
  windowMs: 15 * MINUTE,
  limit: 300,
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
  keyGenerator: (req: Request) => {
    const userId = (req as Request & { user?: { id: number } }).user?.id;
    return userId ? `user:${userId}` : ipKeyGenerator(req.ip ?? "");
  },
  skipFailedRequests: true,
  store: new RedisOrMemoryStore("rl:user-email:"),
  ...tooManyRequests("Too many codes requested, please try again in an hour"),
});

// Pickup verification: 5 wrong codes per provider per 5 minutes, so a
// 6-digit OTP can't be guessed. Only a wrong code counts (the controller sets
// res.locals.wrongCode); a pickup, "already used", "cancelled" or a typo in
// the format gives the attempt back.
export const verifyLimiter = rateLimit({
  windowMs: 5 * MINUTE,
  limit: 5,
  keyGenerator: (req: Request) => {
    const userId = (req as Request & { user?: { id: number } }).user?.id;
    return userId ? `user:${userId}` : ipKeyGenerator(req.ip ?? "");
  },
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
