import fs from "fs/promises";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/auth_middleware";
import { createFoodPost } from "../../../services/food_management/post_food/post_food.service";

function parsePositiveInt(value: unknown): number | null {
    const num =
        typeof value === "number"
            ? value
            : typeof value === "string" && value.trim() !== ""
                ? Number(value)
                : NaN;

    if (!Number.isInteger(num) || num <= 0) {
        return null;
    }
    return num;
}

function parseOptionalBoolean(value: unknown): boolean | "INVALID" {
    if (value === undefined || value === null || value === "") {
        return false;
    }
    if (typeof value === "boolean") {
        return value;
    }
    if (typeof value === "string") {
        const normalized = value.trim().toLowerCase();
        if (normalized === "true") return true;
        if (normalized === "false") return false;
    }
    return "INVALID";
}

function parseOptionalDate(value: unknown): Date | null | "INVALID" {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    if (typeof value !== "string" && typeof value !== "number") {
        return "INVALID";
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "INVALID" : date;
}

function parseOptionalCoord(
    value: unknown,
    min: number,
    max: number,
): number | null | "INVALID" {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    const num =
        typeof value === "number"
            ? value
            : typeof value === "string"
                ? Number(value)
                : NaN;

    if (!Number.isFinite(num) || num < min || num > max) {
        return "INVALID";
    }
    return num;
}

function parseAllergenIds(value: unknown): number[] | "INVALID" {
    if (value === undefined || value === null || value === "") {
        return [];
    }

    let rawList: unknown[];
    if (Array.isArray(value)) {
        rawList = value;
    } else if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed.startsWith("[")) {
            try {
                const parsed = JSON.parse(trimmed);
                if (!Array.isArray(parsed)) return "INVALID";
                rawList = parsed;
            } catch {
                return "INVALID";
            }
        } else {
            rawList = trimmed.split(",").map((item) => item.trim());
        }
    } else {
        return "INVALID";
    }

    const ids: number[] = [];
    for (const item of rawList) {
        const id = parsePositiveInt(item);
        if (id === null) {
            return "INVALID";
        }
        ids.push(id);
    }
    return ids;
}

async function cleanupUploadedFiles(files: Express.Multer.File[]) {
    await Promise.allSettled(files.map((file) => fs.unlink(file.path)));
}

export const postFood = async (req: AuthenticatedRequest, res: Response) => {
    const uploadedFiles = Array.isArray(req.files) ? req.files : [];

    const fail = async (status: number, message: string) => {
        return res.status(status).json({ message });
    };
    await cleanupUploadedFiles(uploadedFiles);

    try {
        const ownerId = req.user?.id;
        if (!ownerId) {
            return fail(401, "Authentication required");
        }

        const {
            category_id,
            pickup_address_id,
            title,
            description,
            ingredients,
            is_vegetarian,
            total_quantity,
            quantity_unit,
            prepared_at,
            available_until,
            approximate_latitude,
            approximate_longitude,
            images,
            allergen_ids,
        } = req.body ?? {};

        const parsedCategoryId = parsePositiveInt(category_id);
        const parsedAddressId = parsePositiveInt(pickup_address_id);
        const parsedQuantity = parsePositiveInt(total_quantity);

        if (!parsedCategoryId || !parsedAddressId || !parsedQuantity) {
            return fail(
                400,
                "category_id, pickup_address_id, and total_quantity must be positive integers",
            );
        }

        if (
            typeof title !== "string" ||
            !title.trim() ||
            typeof quantity_unit !== "string" ||
            !quantity_unit.trim()
        ) {
            return fail(400, "title and quantity_unit are required");
        }

        const trimmedTitle = title.trim();
        if (trimmedTitle.length > 200) {
            return fail(400, "title must be at most 200 characters");
        }

        const trimmedUnit = quantity_unit.trim();
        if (trimmedUnit.length > 50) {
            return fail(400, "quantity_unit must be at most 50 characters");
        }

        if (
            description !== undefined &&
            description !== null &&
            typeof description !== "string"
        ) {
            return fail(400, "description must be a string");
        }

        if (
            ingredients !== undefined &&
            ingredients !== null &&
            typeof ingredients !== "string"
        ) {
            return fail(400, "ingredients must be a string");
        }

        const parsedIsVegetarian = parseOptionalBoolean(is_vegetarian);
        if (parsedIsVegetarian === "INVALID") {
            return fail(400, "is_vegetarian must be a boolean");
        }

        const parsedAvailableUntil = parseOptionalDate(available_until);
        if (!parsedAvailableUntil || parsedAvailableUntil === "INVALID") {
            return fail(400, "Valid available_until is required");
        }

        if (parsedAvailableUntil.getTime() <= Date.now()) {
            return fail(400, "available_until must be in the future");
        }

        const parsedPreparedAt = parseOptionalDate(prepared_at);
        if (parsedPreparedAt === "INVALID") {
            return fail(400, "Invalid prepared_at date");
        }

        if (
            parsedPreparedAt &&
            parsedAvailableUntil.getTime() <= parsedPreparedAt.getTime()
        ) {
            return fail(400, "available_until must be after prepared_at");
        }

        const parsedLat = parseOptionalCoord(approximate_latitude, -90, 90);
        const parsedLng = parseOptionalCoord(approximate_longitude, -180, 180);
        if (parsedLat === "INVALID" || parsedLng === "INVALID") {
            return fail(400, "Invalid approximate coordinates");
        }

        const uploadedImageUrls = uploadedFiles.map(
            (file) => `/uploads/food/${file.filename}`,
        );

        let bodyImageUrls: string[] = [];
        if (images !== undefined && images !== null && images !== "") {
            const rawImages = Array.isArray(images) ? images : [images];
            if (
                rawImages.some(
                    (url) =>
                        typeof url !== "string" || !url.trim() || url.trim().length > 500,
                )
            ) {
                return fail(
                    400,
                    "images must be non-empty URL strings (max 500 characters each)",
                );
            }
            bodyImageUrls = rawImages.map((url) => url.trim());
        }

        const normalizedAllergenIds = parseAllergenIds(allergen_ids);
        if (normalizedAllergenIds === "INVALID") {
            return fail(400, "allergen_ids must be an array of positive integers");
        }

        const result = await createFoodPost({
            owner_id: ownerId,
            category_id: parsedCategoryId,
            pickup_address_id: parsedAddressId,
            title: trimmedTitle,
            description:
                typeof description === "string" ? description.trim() || null : null,
            ingredients:
                typeof ingredients === "string" ? ingredients.trim() || null : null,
            is_vegetarian: parsedIsVegetarian,
            total_quantity: parsedQuantity,
            quantity_unit: trimmedUnit,
            prepared_at: parsedPreparedAt,
            available_until: parsedAvailableUntil,
            approximate_latitude: parsedLat,
            approximate_longitude: parsedLng,
            images: [...uploadedImageUrls, ...bodyImageUrls],
            allergen_ids: normalizedAllergenIds,
        });

        if (result.status === "CATEGORY_NOT_FOUND") {
            return fail(404, "Food category not found");
        }

        if (result.status === "ADDRESS_NOT_FOUND") {
            return fail(404, "Pickup address not found");
        }

        if (result.status === "ALLERGEN_NOT_FOUND") {
            return fail(400, "One or more allergens not found");
        }

        return res.status(201).json({
            message: "Food post created successfully",
            data: result.foodPost,
        });
    } catch (error) {
        console.error("postFood failed:", error);
        return fail(500, "Internal server error");
    }
};
