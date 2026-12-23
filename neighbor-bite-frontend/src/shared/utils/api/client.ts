import axios from "axios";
import { clearSession, getAccessToken, updateSession } from "../auth/session";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";

const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Automatically attach the token to every request
api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Silent refresh
let refreshing: Promise<string> | null = null;

async function getNewAccessToken(): Promise<string> {
  const { data } = await axios.post(`${BASE_URL}/api/auth/refresh`, null, {
    withCredentials: true,
  });
  updateSession(data.data.accessToken, data.data.user);
  return data.data.accessToken;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;

    const shouldRefresh =
      error.response?.status === 401 &&
      request &&
      !request._retried && // only retry once
      getAccessToken() && // the user was logged in
      !request.url?.startsWith("/api/auth/");

    if (!shouldRefresh) {
      return Promise.reject(error);
    }

    request._retried = true;

    try {
      refreshing ??= getNewAccessToken().finally(() => (refreshing = null));
      await refreshing;
      return api(request);
    } catch (refreshError) {
      if (axios.isAxiosError(refreshError) && refreshError.response) {
        clearSession();
        window.location.assign("/login");
      }
      return Promise.reject(error);
    }
  },
);

export async function apiGet<T>(path: string): Promise<T> {
  const { data } = await api.get<T>(path);
  return data;
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await api.post<T>(path, body);
  return data;
}

export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await api.put<T>(path, body);
  return data;
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await api.patch<T>(path, body);
  return data;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const { data } = await api.delete<T>(path);
  return data;
}

export default api;

/* file upload (multipart/form-data */
export async function apiUpload<T>(path: string, body: FormData): Promise<T> {
  const { data } = await api.post<T>(path, body, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

/** Turns a server path such as "/uploads/avatars/a.webp" into a full URL. */
export function fileUrl(path: string): string {
  return /^https?:\/\//i.test(path) ? path : `${BASE_URL}${path}`;
}
