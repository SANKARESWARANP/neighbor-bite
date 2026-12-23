import { useEffect, useState, type ReactNode } from "react";
import { clearSession, getAccessToken, saveSession, updateStoredUser } from "../../../shared/utils/auth/session";
import { getMe, logoutUser } from "../api/auth.api";
import type { AuthUser } from "../types/auth.types";
import { AuthContext } from "./AuthContext";

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  // Only need to check with the server if a token is saved.
  const [loading, setLoading] = useState(() => getAccessToken() !== null);

  // On page load: if a token is saved, ask the server who the user is.
  // An expired token is refreshed automatically by client.ts.
  useEffect(() => {
    if (!getAccessToken()) return;

    let cancelled = false;
    getMe()
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function login(accessToken: string, newUser: AuthUser, remember: boolean) {
    saveSession(accessToken, newUser, remember);
    setUser(newUser);
  }

  function updateUser(updated: AuthUser) {
    updateStoredUser(updated);
    setUser(updated);
  }

  async function logout() {
    try {
      await logoutUser();
    } catch {
      // Log out on this device even if the server can't be reached.
    }
    clearSession();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}
