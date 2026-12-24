// Run with: npm run seed
//
// Needs in .env:
//   ADMIN_EMAIL     required
//   ADMIN_PASSWORD  required, 8 to 128 characters
//   ADMIN_NAME      optional, defaults to "Admin"
//   USER_EMAIL      required
//   USER_PASSWORD   required, 8 to 128 characters
//   USER_NAME       optional, defaults to "User"

import bcrypt from "bcrypt";
import { Allergen, FoodCategory, sequelize, User, type UserRole } from "../models";
import { connectRedis, disconnectRedis } from "../config/redis/redis";
import { clearCatalogCache } from "../services/public/catalog/catalog.service";

const CATEGORIES = [
  { name: "Cooked meals", icon: "flame", sort_order: 1, max_shelf_life_hours: 6, description: "Eat within 2 hours of pickup or refrigerate immediately. Reheat thoroughly." },
  { name: "Bakery", icon: "bread", sort_order: 2, max_shelf_life_hours: 48, description: "Bread, buns, cakes and other baked goods." },
  { name: "Fruits & vegetables", icon: "leaf", sort_order: 3, max_shelf_life_hours: 72, description: "Fresh, uncooked fruit and vegetables." },
  { name: "Packaged food", icon: "box", sort_order: 4, max_shelf_life_hours: null, description: "Sealed, labelled products within the printed expiry date." },
  { name: "Dairy", icon: "snow", sort_order: 5, max_shelf_life_hours: 12, description: "Milk, curd, paneer and other dairy products. Keep refrigerated." },
  { name: "Snacks & sweets", icon: "star", sort_order: 6, max_shelf_life_hours: 24, description: "Savoury snacks and sweets." },
  { name: "Beverages", icon: "cup", sort_order: 7, max_shelf_life_hours: 24, description: "Drinks, juices and other beverages." },
];

const ALLERGENS = ["Milk", "Tree nuts", "Peanuts", "Eggs", "Gluten", "Soy", "Fish", "Shellfish", "Sesame"];

// Seeds one account from <PREFIX>_EMAIL, <PREFIX>_PASSWORD and <PREFIX>_NAME.
async function seedAccount(prefix: "ADMIN" | "USER", role: UserRole, defaultName: string) {
  const email = (process.env[`${prefix}_EMAIL`] ?? "").trim().toLowerCase();
  const password = process.env[`${prefix}_PASSWORD`] ?? "";
  const displayName = process.env[`${prefix}_NAME`]?.trim() || defaultName;
  const label = role === "ADMIN" ? "Admin" : "User";

  if (!email || !password) {
    throw new Error(`Set ${prefix}_EMAIL and ${prefix}_PASSWORD in .env`);
  }
  if (password.length < 8 || password.length > 128) {
    throw new Error(`${prefix}_PASSWORD must be between 8 and 128 characters`);
  }

  const existing = await User.findOne({ where: { email } });
  if (existing) {
    if (existing.role !== role) {
      throw new Error(`${email} already exists as a ${existing.role} account`);
    }
    console.log(`${label} ${email} already exists`);
    return;
  }

  await User.create({
    email,
    password_hash: await bcrypt.hash(password, 12),
    display_name: displayName,
    role,
    status: "ACTIVE",
    email_verified_at: new Date(),
  });
  console.log(`${label} ${email} created`);
}

async function seedCategories() {
  let created = 0;
  for (const category of CATEGORIES) {
    const [, isNew] = await FoodCategory.findOrCreate({
      where: { name: category.name },
      defaults: category,
    });
    if (isNew) created++;
  }
  console.log(`Food categories: ${created} added, ${CATEGORIES.length - created} already there`);
}

async function seedAllergens() {
  let created = 0;
  for (const name of ALLERGENS) {
    const [, isNew] = await Allergen.findOrCreate({ where: { name } });
    if (isNew) created++;
  }
  console.log(`Allergens: ${created} added, ${ALLERGENS.length - created} already there`);
}

async function main() {
  await sequelize.authenticate();
  await sequelize.sync(); // creates missing tables only; never changes or drops existing ones
  await seedAccount("ADMIN", "ADMIN", "Admin");
  await seedAccount("USER", "USER", "User");
  await seedCategories();
  await seedAllergens();
  await clearCachedCatalog();
}

// So new categories and allergens show up at once instead of after the cache
// expires. Seeding still succeeds if Redis can't be reached.
async function clearCachedCatalog() {
  try {
    await connectRedis();
    await clearCatalogCache();
  } catch (error) {
    console.warn("Could not clear the cached catalog:", error instanceof Error ? error.message : error);
  }
}

main()
  .then(() => console.log("Seeding done"))
  .catch((error) => {
    console.error("Seeding failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => Promise.all([sequelize.close(), disconnectRedis().catch(() => {})]));
