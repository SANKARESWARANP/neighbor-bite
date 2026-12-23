import api, { apiDelete, apiGet, apiPost, apiPut } from '../../../shared/utils/api/client';
import type { ChangePasswordPayload, NotificationSettings, Session } from '../types/settings.types';

interface DataResponse<T> {
  message?: string;
  data: T;
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  return (await apiGet<DataResponse<NotificationSettings>>('/api/me/notification-preferences')).data;
}

export async function saveNotificationSettings(settings: NotificationSettings): Promise<NotificationSettings> {
  return (await apiPut<DataResponse<NotificationSettings>>('/api/me/notification-preferences', settings)).data;
}

export async function getSessions(): Promise<Session[]> {
  return (await apiGet<DataResponse<Session[]>>('/api/me/sessions')).data;
}

export async function logoutSession(id: number): Promise<void> {
  await apiDelete(`/api/me/sessions/${id}`);
}

export async function logoutOtherSessions(): Promise<number> {
  return (await apiPost<DataResponse<{ count: number }>>('/api/me/sessions/logout-others')).data.count;
}

export async function changePassword(payload: ChangePasswordPayload): Promise<string> {
  return (await apiPost<{ message: string }>('/api/me/password', payload)).message;
}

/** Step 1 of deleting the account: checks the password and emails a code. */
export async function requestDeletionCode(password: string): Promise<{ email: string }> {
  return (await apiPost<DataResponse<{ email: string }>>('/api/me/delete-account/code', { password })).data;
}

/** Step 2: deletes (anonymises) the account. */
export async function deleteAccount(password: string, code: string): Promise<void> {
  await api.delete('/api/me', { data: { password, code } });
}

/** Hides the account and logs out everywhere; logging in again reactivates it. */
export async function deactivateAccount(password: string): Promise<void> {
  await apiPost('/api/me/deactivate', { password });
}
