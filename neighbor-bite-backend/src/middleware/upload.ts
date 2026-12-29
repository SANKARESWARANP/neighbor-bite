import { randomUUID } from "crypto";
import type { NextFunction, Request, Response } from "express";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import multer, { MulterError } from "multer";
import sharp from "sharp";
import { setting } from "../services/public/settings/settings.service";
import { AppError } from "./error_handler";

// Uploaded files are saved in <project root>/uploads and served at /uploads.
export const UPLOAD_ROOT = path.resolve(process.cwd(), "uploads");
const FOOD_IMAGES_DIR = path.join(UPLOAD_ROOT, "food-images");

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Reads JPG, PNG or WebP photos from one form field. The size limit is an admin
// setting, so it's looked up for each upload. Files are held in memory until one
// of the save functions below checks and saves them.
function imagesUpload(field: string, maxFiles: () => number | Promise<number>, single = false) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const [maxMb, files] = await Promise.all([setting("listings.max_image_mb"), maxFiles()]);
    const upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: maxMb * 1024 * 1024, files },
      fileFilter: (_req, file, callback) => {
        if (!ALLOWED_TYPES.includes(file.mimetype)) {
          return callback(new AppError(400, "Only JPG, PNG or WebP images are allowed"));
        }
        callback(null, true);
      },
    });
    const read = single ? upload.single(field) : upload.array(field, files);
    read(req, res, (error: unknown) => {
      if (!(error instanceof MulterError)) return next(error);
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(new AppError(413, `Each image must be ${maxMb} MB or smaller`));
      }
      if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
        return next(new AppError(400, `Send up to ${files} image${files === 1 ? "" : "s"} in the "${field}" field`));
      }
      next(error);
    });
  };
}

export const foodImagesUpload = imagesUpload("images", () => setting("listings.max_photos"));

// Converts each photo to WebP (max 1600 px, location data removed) and saves it
// in uploads/food-images. Returns the URLs. If any file isn't a real image,
// nothing is saved.
export async function saveFoodImages(files: Express.Multer.File[]) {
  return saveImages(files, FOOD_IMAGES_DIR, "/uploads/food-images/");
}

async function saveImages(files: Express.Multer.File[], dir: string, urlPrefix: string) {
  const converted: Buffer[] = [];
  for (const [index, file] of files.entries()) {
    try {
      converted.push(
        await sharp(file.buffer)
          .rotate()
          .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer(),
      );
    } catch {
      throw new AppError(400, `Image ${index + 1} is not a valid image file`);
    }
  }

  await mkdir(dir, { recursive: true });
  const urls: string[] = [];
  for (const image of converted) {
    const fileName = `${randomUUID()}.webp`;
    await writeFile(path.join(dir, fileName), image);
    urls.push(`${urlPrefix}${fileName}`);
  }
  return urls;
}

// Removes saved photos, e.g. when creating the post fails after saving them.
export async function deleteFoodImages(urls: string[]) {
  await Promise.all(
    urls.map((url) =>
      unlink(path.join(FOOD_IMAGES_DIR, path.basename(url))).catch(() => undefined),
    ),
  );
}

// ----- Report evidence -----

const REPORT_IMAGES_DIR = path.join(UPLOAD_ROOT, "report-images");
export const MAX_REPORT_IMAGES = 3;

export const reportImagesUpload = imagesUpload("images", () => MAX_REPORT_IMAGES);

// Same conversion as food photos, saved in uploads/report-images.
export async function saveReportImages(files: Express.Multer.File[]) {
  return saveImages(files, REPORT_IMAGES_DIR, "/uploads/report-images/");
}

export async function deleteReportImages(urls: string[]) {
  await Promise.all(
    urls.map((url) => unlink(path.join(REPORT_IMAGES_DIR, path.basename(url))).catch(() => undefined)),
  );
}

// ----- Profile photos -----

const AVATARS_DIR = path.join(UPLOAD_ROOT, "avatars");
const AVATAR_URL_PREFIX = "/uploads/avatars/";

export const avatarUpload = imagesUpload("avatar", () => 1, true);

// Crops the photo to a 256 px square WebP (location data removed), saves it in
// uploads/avatars and returns its URL.
export async function saveAvatar(file: Express.Multer.File) {
  let image: Buffer;
  try {
    image = await sharp(file.buffer)
      .rotate()
      .resize({ width: 256, height: 256, fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new AppError(400, "The photo is not a valid image file");
  }

  await mkdir(AVATARS_DIR, { recursive: true });
  const fileName = `${randomUUID()}.webp`;
  await writeFile(path.join(AVATARS_DIR, fileName), image);
  return `${AVATAR_URL_PREFIX}${fileName}`;
}

// Removes a photo saved by saveAvatar. Ignores anything else, such as an
// external avatar URL.
export async function deleteAvatar(url: string | null | undefined) {
  if (!url?.startsWith(AVATAR_URL_PREFIX)) return;
  await unlink(path.join(AVATARS_DIR, path.basename(url))).catch(() => undefined);
}
