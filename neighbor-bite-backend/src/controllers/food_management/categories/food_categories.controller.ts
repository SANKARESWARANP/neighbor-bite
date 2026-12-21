import type { Request, Response } from "express";
import { getActiveFoodCategories } from "../../../services/food_management/categories/food_categories.service";

export const getFoodCategories = async (_req: Request, res: Response) => {
  try {
    const categories = await getActiveFoodCategories();

    return res.status(200).json({
      message: "Food categories fetched successfully",
      data: categories,
    });
  } catch (error) {
    console.error("getFoodCategories failed:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};
