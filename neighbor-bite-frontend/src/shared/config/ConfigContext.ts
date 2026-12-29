import { createContext, useContext } from 'react';

/** Platform settings the app needs. Admins change them at /admin/settings. */
export interface AppConfig {
  /** Read-only for everyone but admins */
  maintenance: boolean;
  max_photos: number;
  max_image_mb: number;
  /** For new food posts; 0 = any time in the future */
  min_minutes_before_deadline: number;
  reminder_minutes: number;
  ai: {
    photo_recognition: boolean;
    descriptions: boolean;
    recommendations: boolean;
    assistant: boolean;
  };
}

// Same as the server's defaults (settings.service.ts), used until the real ones arrive.
export const DEFAULT_CONFIG: AppConfig = {
  maintenance: false,
  max_photos: 5,
  max_image_mb: 5,
  min_minutes_before_deadline: 0,
  reminder_minutes: 30,
  ai: { photo_recognition: true, descriptions: true, recommendations: true, assistant: true },
};

export interface ConfigContextValue {
  config: AppConfig;
  /** Loads it again, e.g. right after an admin saves. */
  reloadConfig: () => void;
}

export const ConfigContext = createContext<ConfigContextValue>({ config: DEFAULT_CONFIG, reloadConfig: () => {} });

export const useConfig = () => useContext(ConfigContext);
