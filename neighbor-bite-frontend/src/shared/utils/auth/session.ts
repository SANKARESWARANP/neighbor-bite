
const TOKEN_KEY = 'access_token';
const USER_KEY = 'user';

export function saveSession(accessToken: string, user: unknown, remember: boolean): void {
  clearSession();
  const store = remember ? localStorage : sessionStorage;
  store.setItem(TOKEN_KEY, accessToken);
  store.setItem(USER_KEY, JSON.stringify(user));
}

export function updateSession(accessToken: string, user: unknown): void {
  const store = localStorage.getItem(TOKEN_KEY) !== null ? localStorage : sessionStorage;
  store.setItem(TOKEN_KEY, accessToken);
  store.setItem(USER_KEY, JSON.stringify(user));
}

export function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
}

export function clearSession(): void {
  for (const store of [localStorage, sessionStorage]) {
    store.removeItem(TOKEN_KEY);
    store.removeItem(USER_KEY);
  }
}

/** Updates the saved user (e.g. after a profile edit) without touching the token. */
export function updateStoredUser(user: unknown): void {
  const store = localStorage.getItem(TOKEN_KEY) !== null ? localStorage : sessionStorage;
  if (store.getItem(TOKEN_KEY) !== null) {
    store.setItem(USER_KEY, JSON.stringify(user));
  }
}
