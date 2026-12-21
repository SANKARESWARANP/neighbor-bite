import {
  MemoryStore,
  type ClientRateLimitInfo,
  type IncrementResponse,
  type Options,
  type Store,
} from "express-rate-limit";
import { RedisStore, type RedisReply } from "rate-limit-redis";
import { redis } from "./redis";

let lastError = "";
function logOnce(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message !== lastError) {
    lastError = message;
    console.error("Rate limit store: Redis failed, counting in memory:", message);
  }
}

// Counts hits in Redis while it is connected, so limits survive restarts and
// are shared by every server. With REDIS_URL unset, or while Redis is down,
// counts stay in this process's memory: limits keep working and never cause a 500.
export class RedisOrMemoryStore implements Store {
  private readonly memory = new MemoryStore();
  private options?: Options;
  private shared?: Promise<RedisStore>;

  // Each limiter needs its own prefix, so their counts don't mix in Redis.
  constructor(readonly prefix: string) {}

  init(options: Options) {
    this.options = options;
    this.memory.init(options);
  }

  // Created on first use, not in init(): rateLimit() calls init() when the
  // module loads, before connectRedis(), and any command then would make
  // ioredis connect early.
  private redisStore(): Promise<RedisStore> | null {
    if (!redis || redis.status !== "ready" || !this.options) return null;
    if (!this.shared) {
      const client = redis;
      const store = new RedisStore({
        prefix: this.prefix,
        sendCommand: (command: string, ...args: string[]) =>
          client.call(command, ...args) as Promise<RedisReply>,
      });
      this.shared = store.init(this.options).then(() => store);
      this.shared.catch(() => {
        this.shared = undefined;
      });
    }
    return this.shared;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const store = this.redisStore();
    if (store) {
      try {
        return await (await store).increment(key);
      } catch (error) {
        logOnce(error);
      }
    }
    return this.memory.increment(key);
  }

  async decrement(key: string) {
    const store = this.redisStore();
    if (store) {
      try {
        return await (await store).decrement(key);
      } catch (error) {
        logOnce(error);
      }
    }
    return this.memory.decrement(key);
  }

  async resetKey(key: string) {
    const store = this.redisStore();
    if (store) {
      try {
        await (await store).resetKey(key);
      } catch (error) {
        logOnce(error);
      }
    }
    return this.memory.resetKey(key);
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const store = this.redisStore();
    if (store) {
      try {
        return await (await store).get(key);
      } catch (error) {
        logOnce(error);
      }
    }
    return this.memory.get(key);
  }

  shutdown() {
    this.memory.shutdown();
  }
}
