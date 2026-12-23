export interface AuthUser {
  user_id: number;
  email: string;
  display_name: string;
  phone?: string | null;
  avatar_url?: string | null;
  role?: 'USER' | 'ADMIN';
}

/** Login and register both return a session. */
export interface AuthSessionResponse {
  message: string;
  data: {
    accessToken: string;
    user: AuthUser;
    /** Login only: true when this login reactivated a deactivated account. */
    reactivated?: boolean;
  };
}

export interface MessageResponse {
  message: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  display_name: string;
  email: string;
  password: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  email: string;
  code: string;
  new_password: string;
}

/** Router state passed between the auth pages. */
export interface AuthNavState {
  email?: string;
  notice?: string;
}
