import api from "../../../shared/utils/api/client";
import type {
  AuthUser,
  AuthSessionResponse,
  ForgotPasswordPayload,
  LoginPayload,
  MessageResponse,
  RegisterPayload,
  ResetPasswordPayload,
} from "../types/auth.types";

export async function loginUser(payload: LoginPayload): Promise<AuthSessionResponse> {
  const { data } = await api.post<AuthSessionResponse>("/api/auth/login", payload, {
    withCredentials: true,
  });
  return data;
}

export async function registerUser(payload: RegisterPayload): Promise<AuthSessionResponse> {
  const { data } = await api.post<AuthSessionResponse>("/api/auth/register", payload, {
    withCredentials: true,
  });
  return data;
}

export async function forgotPassword(payload: ForgotPasswordPayload): Promise<MessageResponse> {
  const { data } = await api.post<MessageResponse>("/api/auth/forgot-password", payload);
  return data;
}

export async function resetPassword(payload: ResetPasswordPayload): Promise<MessageResponse> {
  const { data } = await api.post<MessageResponse>("/api/auth/reset-password", payload);
  return data;
}

export async function getMe(): Promise<AuthUser> {
  const { data } = await api.get<{ data: AuthUser }>("/api/me");
  return data.data;
}

export async function logoutUser(): Promise<void> {
  await api.post("/api/auth/logout", null, { withCredentials: true });
}
