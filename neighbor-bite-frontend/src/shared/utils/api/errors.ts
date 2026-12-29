import axios from 'axios';

export interface ApiErrorBody {
  message?: string;
  code?: string;
  attemptsLeft?: number;
  retryAfterSeconds?: number;
}

export interface ApiErrorInfo {
  status: number | null;
  message: string;
  /** Machine-readable error code from the server, e.g. "PASSWORD_REUSED". */
  code?: string;
  /** The raw response body, for extra fields such as attemptsLeft. */
  data?: ApiErrorBody;
}

/**
 * Turns an axios error into an HTTP status and a message that can be shown
 * to the user. Rate limits and network failures get friendly messages.
 */
export function getApiError(error: unknown, fallback: string): ApiErrorInfo {
  if (!axios.isAxiosError<ApiErrorBody>(error)) {
    return { status: null, message: fallback };
  }

  if (!error.response) {
    return {
      status: null,
      message: "Can't reach the server. Check your connection and try again.",
    };
  }

  const { status, data } = error.response;

  const extra = { code: data?.code, data };

  if (status === 429) {
    return {
      status,
      message: data?.message ?? 'Too many attempts. Please wait a while and try again.',
      ...extra,
    };
  }

  if (status >= 500 && data?.code !== 'MAINTENANCE') {
    return { status, message: fallback, ...extra };
  }

  return { status, message: data?.message ?? fallback, ...extra };
}
