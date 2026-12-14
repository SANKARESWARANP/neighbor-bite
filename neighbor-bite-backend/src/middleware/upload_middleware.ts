import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";

export const UPLOADS_ROOT = path.resolve(process.cwd(), "uploads");
const FOOD_UPLOADS_DIR = path.join(UPLOADS_ROOT, "food");

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_FOOD_IMAGES = 5;

fs.mkdirSync(FOOD_UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, FOOD_UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FOOD_IMAGES,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error("Only JPEG, PNG, WebP, and GIF images are allowed"));
      return;
    }
    cb(null, true);
  },
});

export function uploadFoodImages(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  upload.array("images", MAX_FOOD_IMAGES)(req, res, (err: unknown) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: err.message });
    }

    if (err instanceof Error) {
      return res.status(400).json({ message: err.message });
    }

    return res.status(400).json({ message: "Image upload failed" });
  });
}
