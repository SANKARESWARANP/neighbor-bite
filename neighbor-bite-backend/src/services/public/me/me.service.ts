import { UniqueConstraintError } from "sequelize";
import { Address, sequelize, User, UserPreference } from "../../../models";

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
