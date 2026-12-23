import { createContext, useContext } from "react";
import type { AuthUser } from "../types/auth.types";

export interface AuthContextValue {
  user: AuthUser | null;
  /** True while the app checks, on page load, whether the user is logged in. */
  loading: boolean;
  login: (accessToken: string, user: AuthUser, remember: boolean) => void;
  logout: () => Promise<void>;
  /** Replaces the logged-in user's details, e.g. after a profile edit. */
  updateUser: (user: AuthUser) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}
