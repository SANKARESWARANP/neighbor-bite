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

  await mkdir(FOOD_IMAGES_DIR, { recursive: true });
  const urls: string[] = [];
  for (const image of converted) {
    const fileName = `${randomUUID()}.webp`;
    await writeFile(path.join(FOOD_IMAGES_DIR, fileName), image);
    urls.push(`/uploads/food-images/${fileName}`);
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
