export interface NotificationSettings {
  email_enabled: boolean;
  reservation_updates: boolean;
  pickup_reminders: boolean;
}

export interface Session {
  session_id: number;
  last_active_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}
