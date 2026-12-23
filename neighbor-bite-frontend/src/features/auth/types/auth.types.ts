export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthUser {
  id: number;
  email: string;
  display_name: string;
  phone?: string | null;
  role?: string;
}

export interface LoginResponse {
  message: string;
  data: {
    accessToken: string;
    user: AuthUser;
  };
}

export interface ApiErrorBody {
  message?: string;
  code?: string;
}
