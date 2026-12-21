import { redis } from "./redis";

function client() {
  return redis !== null && redis.status === "ready" ? redis : null;
}

export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const reader = client();
  if (reader) {
    try {
      const hit = await reader.get(key);
      if (hit !== null) return JSON.parse(hit) as T;
    } catch (error) {
      console.error(`Cache read failed for ${key}:`, error instanceof Error ? error.message : error);
    }
  }

  const value = await load();

  const writer = client();
  if (writer) {
    writer.set(key, JSON.stringify(value), "EX", ttlSeconds).catch((error) => {
      console.error(`Cache write failed for ${key}:`, error instanceof Error ? error.message : error);
    });
  }
  return value;
}

export async function clearCache(...keys: string[]) {
  const writer = client();
  if (!writer || keys.length === 0) return;
  try {
    await writer.del(...keys);
  } catch (error) {
    console.error(`Cache clear failed for ${keys.join(", ")}:`, error instanceof Error ? error.message : error);
  }
}
