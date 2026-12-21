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