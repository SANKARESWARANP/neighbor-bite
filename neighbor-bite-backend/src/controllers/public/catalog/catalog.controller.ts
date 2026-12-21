import type { Request, Response } from "express";
import { listAllergens, listCategories } from "../../../services/public/catalog/catalog.service";

export const getCategories = async (req: Request, res: Response) => {
  const categories = await listCategories();
  return res.status(200).json({ data: categories });
};

export const getAllergens = async (req: Request, res: Response) => {
  const allergens = await listAllergens();
  return res.status(200).json({ data: allergens });
};
