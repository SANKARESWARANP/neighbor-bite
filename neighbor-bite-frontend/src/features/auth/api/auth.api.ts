import api from "../../../shared/utils/api/client";
import type { LoginPayload, LoginResponse } from "../types/auth.types";

export async function loginUser(payload: LoginPayload): Promise<LoginResponse> {
  const { data } = await api.post<LoginResponse>("/api/auth/login", payload, {
    withCredentials: true,
  });
  return data;
}
