import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import multer from "multer";
import sharp from "sharp";
import { AppError } from "./error_handler";

// Uploaded files are saved in <project root>/uploads and served at /uploads.
export const UPLOAD_ROOT = path.resolve(process.cwd(), "uploads");
const FOOD_IMAGES_DIR = path.join(UPLOAD_ROOT, "food-images");

const MAX_FOOD_IMAGES = 5;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Reads up to 5 photos (JPG, PNG or WebP, 5 MB each) from the "images" field.
// Files are held in memory until saveFoodImages() checks and saves them.
export const foodImagesUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_FOOD_IMAGES },
  fileFilter: (req, file, callback) => {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return callback(new AppError(400, "Only JPG, PNG or WebP images are allowed"));
    }
    callback(null, true);
  },
}).array("images", MAX_FOOD_IMAGES);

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

// Reads up to 3 photos (JPG, PNG or WebP, 5 MB each) from the "images" field.
export const reportImagesUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_REPORT_IMAGES },
  fileFilter: (req, file, callback) => {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return callback(new AppError(400, "Only JPG, PNG or WebP images are allowed"));
    }
    callback(null, true);
  },
}).array("images", MAX_REPORT_IMAGES);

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

// Reads one photo (JPG, PNG or WebP, up to 5 MB) from the "avatar" field.
export const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return callback(new AppError(400, "Only JPG, PNG or WebP images are allowed"));
    }
    callback(null, true);
  },
}).single("avatar");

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
