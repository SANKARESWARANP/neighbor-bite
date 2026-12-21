import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import {
  createAddress,
  deleteAddress,
  getPreferences,
  getProfile,
  listAddresses,
  savePreferences,
  updateAddress,
  updateProfile,
  type AddressInput,
  type ProfileUpdate,
} from "../../../services/public/me/me.service";

const PROFILE_TEXT_LIMITS = {
  display_name: 150,
  full_name: 150,
  about: 500,
  avatar_url: 500,
  phone: 30,
} as const;

function cleanText(value: unknown, max: number): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || value.trim().length > max) return undefined;
  return value.trim() || null;
}

function isNumberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && value >= min && value <= max;
}

function parseAddress(body: Record<string, unknown>, isCreate: boolean) {
  const { label, address_line, city, latitude, longitude, is_default } = body;
  const input: AddressInput = {};

  if (isCreate || address_line !== undefined) {
    if (typeof address_line !== "string" || !address_line.trim() || address_line.length > 500) {
      return { error: "address_line is required and must be at most 500 characters" };
    }
    input.address_line = address_line.trim();
  }

  if (label !== undefined) {
    const value = cleanText(label, 100);
    if (value === undefined) return { error: "label must be at most 100 characters" };
    input.label = value;
  }

  if (city !== undefined) {
    const value = cleanText(city, 100);
    if (value === undefined) return { error: "city must be at most 100 characters" };
    input.city = value;
  }

  if (latitude !== undefined) {
    if (latitude !== null && !isNumberBetween(latitude, -90, 90)) {
      return { error: "latitude must be a number between -90 and 90" };
    }
    input.latitude = latitude;
  }

  if (longitude !== undefined) {
    if (longitude !== null && !isNumberBetween(longitude, -180, 180)) {
      return { error: "longitude must be a number between -180 and 180" };
    }
    input.longitude = longitude;
  }

  if (is_default !== undefined) {
    if (typeof is_default !== "boolean") return { error: "is_default must be true or false" };
    input.is_default = is_default;
  }

  return { input };
}

function serverError(res: Response, name: string, error: unknown) {
  console.error(`${name} failed:`, error);
  return res.status(500).json({ message: "Internal server error" });
}

export const getMe = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await getProfile(req.user!.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ data: user });
  } catch (error) {
    return serverError(res, "getMe", error);
  }
};

export const updateMe = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    const changes: ProfileUpdate = {};

    for (const [field, max] of Object.entries(PROFILE_TEXT_LIMITS)) {
      if (body[field] === undefined) continue;

      const value = cleanText(body[field], max);
      if (value === undefined) {
        return res.status(400).json({ message: `${field} must be text of at most ${max} characters` });
      }
      changes[field as keyof ProfileUpdate] = value;
    }

    if (Object.keys(changes).length === 0) {
      return res.status(400).json({ message: "Nothing to update" });
    }

    if (changes.display_name === null) {
      return res.status(400).json({ message: "display_name cannot be empty" });
    }

    if (changes.avatar_url && !/^https?:\/\//i.test(changes.avatar_url)) {
      return res.status(400).json({ message: "avatar_url must be an http or https URL" });
    }

    const result = await updateProfile(req.user!.id, changes);

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({ message: "User not found" });
    }

    if (result.status === "PHONE_TAKEN") {
      return res.status(409).json({ message: "This phone number is already in use" });
    }

    return res.status(200).json({ message: "Profile updated", data: result.user });
  } catch (error) {
    return serverError(res, "updateMe", error);
  }
};

export const getMyAddresses = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const addresses = await listAddresses(req.user!.id);
    return res.status(200).json({ data: addresses });
  } catch (error) {
    return serverError(res, "getMyAddresses", error);
  }
};

export const addMyAddress = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { input, error } = parseAddress(req.body ?? {}, true);
    if (error) {
      return res.status(400).json({ message: error });
    }

    const result = await createAddress(req.user!.id, input!);

    if (result.status === "LIMIT_REACHED") {
      return res.status(400).json({ message: "You can save at most 10 addresses" });
    }

    return res.status(201).json({ message: "Address added", data: result.address });
  } catch (error) {
    return serverError(res, "addMyAddress", error);
  }
};

export const updateMyAddress = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const addressId = Number(req.params.id);
    if (!Number.isInteger(addressId) || addressId < 1) {
      return res.status(404).json({ message: "Address not found" });
    }

    const { input, error } = parseAddress(req.body ?? {}, false);
    if (error) {
      return res.status(400).json({ message: error });
    }

    if (Object.keys(input!).length === 0) {
      return res.status(400).json({ message: "Nothing to update" });
    }

    const address = await updateAddress(req.user!.id, addressId, input!);
    if (!address) {
      return res.status(404).json({ message: "Address not found" });
    }

    return res.status(200).json({ message: "Address updated", data: address });
  } catch (error) {
    return serverError(res, "updateMyAddress", error);
  }
};

export const deleteMyAddress = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const addressId = Number(req.params.id);
    if (!Number.isInteger(addressId) || addressId < 1) {
      return res.status(404).json({ message: "Address not found" });
    }

    const deleted = await deleteAddress(req.user!.id, addressId);
    if (!deleted) {
      return res.status(404).json({ message: "Address not found" });
    }

    return res.status(200).json({ message: "Address deleted" });
  } catch (error) {
    return serverError(res, "deleteMyAddress", error);
  }
};

export const getMyPreferences = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const preferences = await getPreferences(req.user!.id);
    return res.status(200).json({ data: preferences });
  } catch (error) {
    return serverError(res, "getMyPreferences", error);
  }
};

export const updateMyPreferences = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { is_vegetarian = null, search_radius_km = null } = req.body ?? {};

    if (is_vegetarian !== null && typeof is_vegetarian !== "boolean") {
      return res.status(400).json({ message: "is_vegetarian must be true, false or null" });
    }

    if (search_radius_km !== null && !isNumberBetween(search_radius_km, 1, 50)) {
      return res.status(400).json({ message: "search_radius_km must be a number between 1 and 50" });
    }

    const preferences = await savePreferences(req.user!.id, { is_vegetarian, search_radius_km });

    return res.status(200).json({ message: "Preferences saved", data: preferences });
  } catch (error) {
    return serverError(res, "updateMyPreferences", error);
  }
};
