import { User } from "../models";
import type { UserRole, UserStatus } from "../models";

// The account's current status and role, checked on every authenticated
// request so a suspension (or a role change) takes effect at once instead of
// when the 15-minute access token runs out. Cached briefly to save a query
// per request; with several servers, a change shows up within TTL_MS.
const TTL_MS = 30 * 1000;
const MAX_ENTRIES = 10_000;

interface Account {
  status: UserStatus;
  role: UserRole;
  at: number;
}

const cache = new Map<number, Account>();

export async function accountOf(userId: number): Promise<Omit<Account, "at"> | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;

  const user = await User.findByPk(userId, { attributes: ["status", "role"] });
  if (!user) {
    cache.delete(userId);
    return null;
  }
  if (cache.size >= MAX_ENTRIES) cache.clear();
  const account = { status: user.status, role: user.role, at: Date.now() };
  cache.set(userId, account);
  return account;
}

/** Call after changing a user's status or role, so this server sees it now. */
export function forgetAccount(userId: number) {
  cache.delete(userId);
}
