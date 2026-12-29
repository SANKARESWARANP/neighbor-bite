import { apiGet, apiPatch } from '../../../../shared/utils/api/client';

export type SettingValue = number | boolean;
export type SettingRule = { default: number; min: number; max: number } | { default: boolean };

export interface PlatformSettings {
  /** By key, e.g. "listings.max_photos" */
  values: Record<string, SettingValue>;
  rules: Record<string, SettingRule>;
  last_change: { at: string; by: string | null } | null;
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  return (await apiGet<{ data: PlatformSettings }>('/api/admin/settings')).data;
}

/** Sends only what changed. */
export async function savePlatformSettings(changes: Record<string, SettingValue>): Promise<PlatformSettings> {
  return (await apiPatch<{ data: PlatformSettings }>('/api/admin/settings', changes)).data;
}
