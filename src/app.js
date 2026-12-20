import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { toNodeHandler } from "better-auth/node";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { getAuth } from "./config/auth.js";
import {
  notFoundHandler,
  errorHandler,
} from "./middlewares/error.middleware.js";

import userRoutes from "./modules/users/user.routes.js";
import sellerApplicationRoutes from "./modules/sellerApplications/sellerApplication.routes.js";
import categoryRoutes from "./modules/categories/category.routes.js";
import listingRoutes from "./modules/listings/listing.routes.js";
import orderRoutes from "./modules/orders/order.routes.js";
import paymentRoutes from "./modules/payments/payment.routes.js";
import reviewRoutes from "./modules/reviews/review.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";
import aiRoutes from "./modules/ai/ai.routes.js";
import uploadRoutes from "./modules/uploads/upload.routes.js";

const app = express();

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server, curl, or configured client origins
      if (!origin || env.trustedOrigins.includes(origin)) {
        return callback(null, true);
      }
      if (!env.isProd) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

if (!env.isProd) {
  app.use(morgan("dev"));
}

app.use(cookieParser());

// Health check (does not require DB)
app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    service: "Bechedaw.com API",
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

// Ensure MongoDB connection is ready (serverless-safe)
app.use(async (_req, _res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

// Mount BetterAuth BEFORE express.json() so it handles raw request streams properly
app.all("/api/auth/*", (req, res, next) => {
  try {
    const auth = getAuth();
    return toNodeHandler(auth)(req, res);
  } catch (err) {
    next(err);
  }
});

// Standard body parsers
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// Modular API Routes
app.use("/api/users", userRoutes);
app.use("/api/seller-applications", sellerApplicationRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/uploads", uploadRoutes);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Welcome to Bechedaw.com Community Buy & Sell Marketplace API",
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
