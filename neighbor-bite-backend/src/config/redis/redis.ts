import { Redis } from "ioredis";
import { env } from "../env";

export const redis: Redis | null = env.redis.url
  ? new Redis(env.redis.url, {
      lazyConnect: true,
      maxRetriesPerRequest: 3,
      retryStrategy: (attempt) => Math.min(attempt * 500, 5000),
    })
  : null;

let lastError = "";
redis?.on("error", (error) => {
  if (error.message !== lastError) {
    lastError = error.message;
    console.error("Redis error:", error.message);
  }
});
redis?.on("ready", () => {
  lastError = "";
  console.log("Redis connected");
});

// Called once at startup
export async function connectRedis() {
  if (!redis) {
    console.log("Redis disabled (REDIS_URL is not set)");
    return;
  }
  await redis.connect();
  await redis.ping();
}

export async function disconnectRedis() {
  if (!redis || redis.status === "end") return;
  if (redis.status === "ready") {
    await redis.quit(); // waits for pending commands, then closes
  } else {
    redis.disconnect(); // still connecting or reconnecting: stop retrying now
  }
}

export function redisStatus() {
  return redis ? redis.status : "disabled";
}
