import { Router } from "express";
import {
  verifyJWT,
  requireRole,
  requireApprovedSeller,
} from "../../middlewares/auth.middleware.js";
import {
  getUserAnalytics,
  getSellerAnalytics,
  getAdminAnalytics,
} from "./analytics.controller.js";

const router = Router();

router.get("/user", verifyJWT, getUserAnalytics);
router.get("/seller", verifyJWT, requireApprovedSeller, getSellerAnalytics);
router.get("/admin", verifyJWT, requireRole("admin"), getAdminAnalytics);

export default router;
