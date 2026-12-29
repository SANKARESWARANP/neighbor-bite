// Platform settings an admin can change at /admin/settings.
//
// Each one has a default here. The settings table only holds what was changed,
// as one row per group: "listings.max_photos" is max_photos in the "listings" row.
// Secrets (API keys, passwords) stay in .env, never in here.

import { env } from "../../../config/env";
import { Setting } from "../../../models";

interface NumberRule {
  default: number;
  min: number;
  max: number;
}
interface SwitchRule {
  default: boolean;
}

const number = (value: number, min: number, max: number): NumberRule => ({ default: value, min, max });
const onOff = (value: boolean): SwitchRule => ({ default: value });

export const SETTING_RULES = {
  "listings.max_photos": number(5, 1, 8),
  /** Every photo upload: food, reports and profile photos */
  "listings.max_image_mb": number(5, 1, 10),
  /** 0 = only has to be in the future */
  "listings.min_minutes_before_deadline": number(0, 0, 240),
  "reports.auto_hide_on_illness": onOff(true),

  /** 0 = no limit */
  "reservations.max_active": number(0, 0, 50),
  /** Percent of pickups collected; below it, one active reservation at a time. 0 = off */
  "reservations.min_reliability": number(0, 0, 90),
  "reservations.reminder_minutes": number(30, 10, 180),
  /** Wrong pickup codes per provider in 5 minutes */
  "reservations.verify_attempts": number(5, 3, 20),
  /** Requests per user. 0 = no limit */
  "reservations.per_hour": number(0, 0, 200),

  "ai.photo_recognition": onOff(true),
  "ai.descriptions": onOff(true),
  "ai.recommendations": onOff(true),
  "ai.assistant": onOff(true),
  /** Requests per user */
  "ai.daily_limit": number(env.ai.dailyLimit, 1, 500),
  /** US dollars, estimated from the tokens used. 0 = no cap */
  "ai.monthly_cap_usd": number(0, 0, 10_000),

  /** Wrong passwords per email and IP in 15 minutes */
  "security.login_attempts": number(5, 3, 10),
  /** Requests per IP */
  "security.api_per_15_min": number(300, 100, 5000),
  "security.access_token_minutes": number(15, 5, 60),
  "security.maintenance_mode": onOff(false),
};

type Rules = typeof SETTING_RULES;
export type SettingKey = keyof Rules;
export type Settings = { [K in SettingKey]: Rules[K]["default"] };
export const SETTING_KEYS = Object.keys(SETTING_RULES) as SettingKey[];

export function splitKey(key: SettingKey) {
  const [group, name] = key.split(".");
  return { group, name };
}
export const SETTING_GROUPS = [...new Set(SETTING_KEYS.map((key) => splitKey(key).group))];

/** What's wrong with a value, or null if it's fine. */
export function settingProblem(key: SettingKey, value: unknown): string | null {
  const rule: NumberRule | SwitchRule = SETTING_RULES[key];
  if (!("min" in rule)) return typeof value === "boolean" ? null : "Must be on or off";
  const ok = typeof value === "number" && Number.isInteger(value) && value >= rule.min && value <= rule.max;
  return ok ? null : `Enter a whole number from ${rule.min} to ${rule.max}`;
}

/** The value of every setting: what's saved, or the default where nothing valid is. */
export function toSettings(rows: Setting[]): Settings {
  const saved = new Map(rows.map((row) => [row.setting_key, row.setting_value]));
  return Object.fromEntries(
    SETTING_KEYS.map((key) => {
      const { group, name } = splitKey(key);
      const value = saved.get(group)?.[name];
      return [key, value !== undefined && settingProblem(key, value) === null ? value : SETTING_RULES[key].default];
    }),
  ) as Settings;
}

// Read on nearly every request, so they're kept in memory. A change shows at once
// on the server that saved it, and within TTL_MS on any other.
const TTL_MS = 30 * 1000;
let cache: { values: Settings; at: number } | null = null;
let loading: Promise<Settings> | null = null;

/** Never fails: if the database can't be read, the last known values (or the defaults) are used. */
export function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < TTL_MS) return Promise.resolve(cache.values);
  loading ??= load().finally(() => (loading = null));
  return loading;
}

async function load() {
  const before = cache;
  let values: Settings;
  try {
    values = toSettings(await Setting.findAll({ where: { setting_key: SETTING_GROUPS } }));
  } catch (error) {
    console.error("Settings not loaded:", error instanceof Error ? error.message : error);
    values = before?.values ?? toSettings([]);
  }
  // Saved while this was loading: what was just read may already be old.
  if (cache !== before) return cache!.values;
  cache = { values, at: Date.now() };
  return values;
}

export async function setting<K extends SettingKey>(key: K): Promise<Settings[K]> {
  return (await getSettings())[key];
}

/** Call after saving, so this server uses the new values now. */
export function setCachedSettings(values: Settings) {
  cache = { values, at: Date.now() };
}

/** GET /api/config: the settings the app itself needs. Anyone can read these. */
export async function publicConfig() {
  const s = await getSettings();
  return {
    maintenance: s["security.maintenance_mode"],
    max_photos: s["listings.max_photos"],
    max_image_mb: s["listings.max_image_mb"],
    min_minutes_before_deadline: s["listings.min_minutes_before_deadline"],
    reminder_minutes: s["reservations.reminder_minutes"],
    ai: {
      photo_recognition: s["ai.photo_recognition"],
      descriptions: s["ai.descriptions"],
      recommendations: s["ai.recommendations"],
      assistant: s["ai.assistant"],
    },
  };
}
