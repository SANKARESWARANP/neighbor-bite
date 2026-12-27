import "dotenv/config";

const problems: string[] = [];

function required(name: string) {
  const value = process.env[name];
  if (!value) {
    problems.push(`${name} is required`);
  }
  return value ?? "";
}

function number(name: string, fallback?: number) {
  const value = process.env[name];
  if (!value) {
    if (fallback === undefined) problems.push(`${name} is required`);
    return fallback ?? 0;
  }
  if (!/^\d+$/.test(value)) {
    problems.push(`${name} must be a number`);
  }
  return Number(value);
}

const isProductionValue = process.env.IS_PRODUCTION ?? "false";
if (isProductionValue !== "true" && isProductionValue !== "false") {
  problems.push("IS_PRODUCTION must be true or false");
}
const isProduction = isProductionValue === "true";

const jwtAccessSecret = required("JWT_ACCESS_SECRET");
if (jwtAccessSecret && jwtAccessSecret.length < 32) {
  problems.push("JWT_ACCESS_SECRET must be at least 32 characters");
}

// Optional: leave REDIS_URL unset to run without Redis.
const redisUrl = process.env.REDIS_URL ?? "";
if (redisUrl && !/^rediss?:\/\//.test(redisUrl)) {
  problems.push("REDIS_URL must start with redis:// or rediss://");
}

if (process.env.DB_PASSWORD === undefined) {
  problems.push("DB_PASSWORD is required (it can be empty)");
}

export const env = {
  port: number("PORT"),
  isProduction,
  clientOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim()),
  jwtAccessSecret,
  db: {
    host: required("DB_HOST"),
    port: number("DB_PORT", 3306),
    name: required("DB_NAME"),
    user: required("DB_USER"),
    password: process.env.DB_PASSWORD ?? "",
  },
  redis: {
    url: redisUrl,
  },
  mail: {
    smtpHost: isProduction ? required("SMTP_HOST") : "smtp.gmail.com",
    user: required("EMAIL_USER"),
    pass: required("EMAIL_PASS"),
  },
  ai: {
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    dailyLimit: number("AI_DAILY_LIMIT", 30),
  },
};

if (problems.length > 0) {
  console.error("Invalid environment configuration:");
  problems.forEach((problem) => console.error(`  - ${problem}`));
  process.exit(1);
}
