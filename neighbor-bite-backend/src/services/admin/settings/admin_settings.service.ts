// Platform settings (wireframe A09): reading them and saving changes.

import { AppError } from "../../../middleware/error_handler";
import { AuditLog, sequelize, Setting, User } from "../../../models";
import { retryOnDeadlock } from "../../../utils/deadlock";
import {
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTING_RULES,
  settingProblem,
  splitKey,
  toSettings,
  setCachedSettings,
  type SettingKey,
} from "../../public/settings/settings.service";

/** GET /api/admin/settings */
export async function readSettings() {
  const rows = await Setting.findAll({
    where: { setting_key: SETTING_GROUPS },
    include: [{ model: User, as: "updater", attributes: ["display_name"] }],
    order: [["updated_at", "DESC"]],
  });
  const last = rows.find((row) => row.updated_by !== null);
  return {
    values: toSettings(rows),
    rules: SETTING_RULES,
    last_change: last ? { at: last.updated_at, by: last.updater?.display_name ?? null } : null,
  };
}

/** PATCH /api/admin/settings { "listings.max_photos": 4, ... }: only what changes. Saves all of it or none. */
export async function saveSettings(adminId: number, input: Record<string, unknown>, ip: string | null) {
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    const problem = SETTING_KEYS.includes(key as SettingKey) ? settingProblem(key as SettingKey, value) : "Unknown setting";
    if (problem) fields[key] = problem;
  }
  if (Object.keys(fields).length > 0) {
    throw new AppError(400, "Some settings need fixing", "INVALID_SETTINGS", { fields });
  }
  const entries = Object.entries(input) as [SettingKey, number | boolean][];
  if (entries.length === 0) throw new AppError(400, "Nothing to save");

  // Every group needs a row to lock, so two admins saving at once can't undo each other. Added outside
  // the transaction: the locks from these inserts would otherwise make simultaneous saves deadlock.
  const missing = SETTING_GROUPS.map((group) => ({ setting_key: group, setting_value: {} }));
  await retryOnDeadlock(() => Setting.bulkCreate(missing, { ignoreDuplicates: true }));

  const save = () => sequelize.transaction(async (transaction) => {
    const rows = await Setting.findAll({
      where: { setting_key: SETTING_GROUPS },
      order: [["setting_key", "ASC"]],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    const before = toSettings(rows);
    const changed = entries.filter(([key, value]) => before[key] !== value);
    if (changed.length === 0) return before;

    for (const row of rows) {
      const mine = changed.filter(([key]) => splitKey(key).group === row.setting_key);
      if (mine.length === 0) continue;
      const added = Object.fromEntries(mine.map(([key, value]) => [splitKey(key).name, value]));
      await row.update({ setting_value: { ...row.setting_value, ...added }, updated_by: adminId }, { transaction });
    }
    await AuditLog.create(
      {
        actor_user_id: adminId,
        action: "SETTINGS_UPDATED",
        entity_type: "settings",
        entity_id: null,
        details: { changes: Object.fromEntries(changed.map(([key, value]) => [key, { from: before[key], to: value }])) },
        ip_address: ip,
      },
      { transaction },
    );
    return toSettings(rows);
  });

  setCachedSettings(await retryOnDeadlock(save));
  return readSettings();
}
