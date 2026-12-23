import { Op, UniqueConstraintError } from "sequelize";
import { deleteAvatar } from "../../../middleware/upload";
import {
  Address,
  NotificationPreference,
  RefreshToken,
  sequelize,
  User,
  UserPreference,
} from "../../../models";

const PROFILE_FIELDS = [
  "user_id",
  "email",
  "phone",
  "display_name",
  "full_name",
  "about",
  "avatar_url",
  "role",
  "email_verified_at",
  "phone_verified_at",
  "created_at",
];

const MAX_ADDRESSES = 10;

export type ProfileUpdate = Partial<
  Record<"display_name" | "full_name" | "about" | "avatar_url" | "phone", string | null>
>;

export interface AddressInput {
  label?: string | null;
  address_line?: string;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  is_default?: boolean;
}

export interface PreferencesInput {
  is_vegetarian: boolean | null;
  search_radius_km: number | null;
}

export function getProfile(userId: number) {
  return User.findByPk(userId, { attributes: PROFILE_FIELDS });
}

export async function updateProfile(userId: number, changes: ProfileUpdate) {
  const user = await User.findByPk(userId);
  if (!user) {
    return { status: "NOT_FOUND" as const };
  }

  const phoneChanged = changes.phone !== undefined && changes.phone !== user.phone;

  try {
    await user.update({
      ...changes,
      ...(phoneChanged ? { phone_verified_at: null } : {}),
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      return { status: "PHONE_TAKEN" as const };
    }
    throw error;
  }

  return { status: "OK" as const, user: await getProfile(userId) };
}

// Points the user at a newly saved photo and removes their previous one.
// Returns null if the user no longer exists.
export async function setAvatar(userId: number, avatarUrl: string) {
  const user = await User.findByPk(userId);
  if (!user) {
    return null;
  }

  const previousUrl = user.avatar_url;
  await user.update({ avatar_url: avatarUrl });
  await deleteAvatar(previousUrl);

  return getProfile(userId);
}

export function listAddresses(userId: number) {
  return Address.findAll({
    where: { user_id: userId },
    order: [
      ["is_default", "DESC"],
      ["created_at", "ASC"],
    ],
  });
}

export function createAddress(userId: number, input: AddressInput) {
  return sequelize.transaction(async (transaction) => {
    const count = await Address.count({ where: { user_id: userId }, transaction });
    if (count >= MAX_ADDRESSES) {
      return { status: "LIMIT_REACHED" as const };
    }

    const isDefault = count === 0 || input.is_default === true;
    if (isDefault) {
      await Address.update(
        { is_default: false },
        { where: { user_id: userId }, transaction },
      );
    }

    const address = await Address.create(
      { ...input, user_id: userId, is_default: isDefault },
      { transaction },
    );

    return { status: "OK" as const, address };
  });
}

export function updateAddress(userId: number, addressId: number, input: AddressInput) {
  return sequelize.transaction(async (transaction) => {
    const address = await Address.findOne({
      where: { address_id: addressId, user_id: userId },
      transaction,
    });
    if (!address) {
      return null;
    }

    const { is_default, ...fields } = input;
    if (is_default) {
      await Address.update(
        { is_default: false },
        { where: { user_id: userId }, transaction },
      );
    }

    await address.update(
      { ...fields, ...(is_default ? { is_default: true } : {}) },
      { transaction },
    );

    return address;
  });
}

export function deleteAddress(userId: number, addressId: number) {
  return sequelize.transaction(async (transaction) => {
    const address = await Address.findOne({
      where: { address_id: addressId, user_id: userId },
      transaction,
    });
    if (!address) {
      return false;
    }

    await address.destroy({ transaction });

    if (address.is_default) {
      const next = await Address.findOne({
        where: { user_id: userId },
        order: [["created_at", "DESC"]],
        transaction,
      });
      await next?.update({ is_default: true }, { transaction });
    }

    return true;
  });
}

export async function getPreferences(userId: number) {
  const preferences = await UserPreference.findByPk(userId);

  return {
    is_vegetarian: preferences?.is_vegetarian ?? null,
    search_radius_km:
      preferences?.search_radius_km != null ? Number(preferences.search_radius_km) : null,
  };
}

export async function savePreferences(userId: number, input: PreferencesInput) {
  const [preferences] = await UserPreference.findOrCreate({ where: { user_id: userId } });
  await preferences.update(input);

  return getPreferences(userId);
}

// ----- Notification preferences -----

export interface NotificationSettings {
  email_enabled: boolean;
  reservation_updates: boolean;
  pickup_reminders: boolean;
}

const NOTIFICATION_FIELDS = [
  "email_enabled",
  "reservation_updates",
  "pickup_reminders",
] as const;

function toNotificationSettings(row: NotificationPreference): NotificationSettings {
  return {
    email_enabled: row.email_enabled,
    reservation_updates: row.reservation_updates,
    pickup_reminders: row.pickup_reminders,
  };
}

// Users without a saved row get the column defaults (created on first read).
export async function getNotificationSettings(userId: number) {
  const [row] = await NotificationPreference.findOrCreate({ where: { user_id: userId } });
  return toNotificationSettings(row);
}

// In-app notifications are always on, so in_app_enabled is never changed here.
export async function saveNotificationSettings(userId: number, input: NotificationSettings) {
  const [row] = await NotificationPreference.findOrCreate({ where: { user_id: userId } });
  await row.update(Object.fromEntries(NOTIFICATION_FIELDS.map((field) => [field, input[field]])));
  return toNotificationSettings(row);
}

// ----- Sessions -----

function activeSessionsWhere(userId: number) {
  return { user_id: userId, revoked_at: null, expires_at: { [Op.gt]: new Date() } };
}

export async function listSessions(userId: number, currentSessionId: number | undefined) {
  const rows = await RefreshToken.findAll({
    attributes: ["refresh_token_id", "created_at", "expires_at"],
    where: activeSessionsWhere(userId),
    order: [["created_at", "DESC"]],
  });

  return rows.map((row) => ({
    session_id: row.refresh_token_id,
    last_active_at: row.created_at,
    expires_at: row.expires_at,
    is_current: row.refresh_token_id === currentSessionId,
  }));
}

/** Logs out one session. Returns false if it isn't one of the user's active sessions. */
export async function revokeSession(userId: number, sessionId: number) {
  const [count] = await RefreshToken.update(
    { revoked_at: new Date() },
    { where: { ...activeSessionsWhere(userId), refresh_token_id: sessionId } },
  );
  return count > 0;
}

/** Logs out every session except the current one. Returns how many were ended. */
export async function revokeOtherSessions(userId: number, currentSessionId: number) {
  const [count] = await RefreshToken.update(
    { revoked_at: new Date() },
    {
      where: {
        ...activeSessionsWhere(userId),
        refresh_token_id: { [Op.ne]: currentSessionId },
      },
    },
  );
  return count;
}
