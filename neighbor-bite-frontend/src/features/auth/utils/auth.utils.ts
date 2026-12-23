import type { AuthUser } from "../types/auth.types";

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function homePathFor(user: Pick<AuthUser, "role">): string {
  return user.role === "ADMIN" ? "/admin" : "/feed";
}
