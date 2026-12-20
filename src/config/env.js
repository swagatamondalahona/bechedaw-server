import dotenv from "dotenv";

dotenv.config();

const rawClientUrls = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((u) => u.trim().replace(/\/$/, ""))
  .filter(Boolean);

const vercelUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, "").replace(/\/$/, "")}`
  : "";

const betterAuthUrl = (
  process.env.BETTER_AUTH_URL ||
  rawClientUrls[0] ||
  `http://localhost:${process.env.PORT || 5000}`
).replace(/\/$/, "");

const trustedOrigins = Array.from(
  new Set(
    [
      ...rawClientUrls,
      betterAuthUrl,
      vercelUrl,
      "http://localhost:3000",
      "http://localhost:5000",
      "https://bechedaw-hub-26.vercel.app",
      "https://bechedaw-hub-26-api.vercel.app",
    ].filter(Boolean)
  )
);

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL),
  mongodbUri: process.env.MONGODB_URI || "",
  betterAuthSecret:
    process.env.BETTER_AUTH_SECRET ||
    "bechedaw-dev-fallback-secret-change-in-production-32chars",
  betterAuthUrl,
  clientUrl: rawClientUrls[0] || "http://localhost:3000",
  trustedOrigins,
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
};
