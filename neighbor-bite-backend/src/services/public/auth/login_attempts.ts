import type { Options } from "express-rate-limit";
import { RedisOrMemoryStore } from "../../../config/redis/rate_limit_store";
import { setting } from "../settings/settings.service";

// Failed logins: 5 (unless an admin changes it) per 15 minutes for each email + IP pair. Counting by the
// pair (not the email alone) means someone else can't lock a user out of
// their own account. The authLimiter still caps each IP across all emails.
//
// Counts live in Redis when it's connected, otherwise in memory.

const WINDOW_MS = 15 * 60 * 1000;

const store = new RedisOrMemoryStore("rl:login-fail:");
store.init({ windowMs: WINDOW_MS } as Options);

function keyFor(email: string, ip: string) {
  return `${email.trim().toLowerCase()}|${ip}`;
}

function secondsUntil(resetTime: Date | undefined) {
  if (!resetTime) return Math.ceil(WINDOW_MS / 1000);
  return Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000));
}

/** Seconds until the pair may try again, or null when it isn't locked. */
export async function getLockout(email: string, ip: string): Promise<number | null> {
  const info = await store.get(keyFor(email, ip));
  if (!info || info.totalHits < (await setting("security.login_attempts"))) return null;
  return secondsUntil(info.resetTime);
}

/** Counts one failed login. Returns attempts left and, at zero, the lockout length. */
export async function recordFailedLogin(email: string, ip: string) {
  const { totalHits, resetTime } = await store.increment(keyFor(email, ip));
  const attemptsLeft = Math.max(0, (await setting("security.login_attempts")) - totalHits);
  return {
    attemptsLeft,
    retryAfterSeconds: attemptsLeft === 0 ? secondsUntil(resetTime) : null,
  };
}

export async function clearFailedLogins(email: string, ip: string) {
  await store.resetKey(keyFor(email, ip));
}
