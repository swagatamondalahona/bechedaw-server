import { Router } from "express";
import { verifyJWT, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  getMySellerApplication,
  submitSellerApplication,
  createSellerApplicationSchema,
  adminListApplications,
  adminReviewApplication,
  reviewApplicationSchema,
} from "./sellerApplication.controller.js";

const router = Router();

router.get("/me", verifyJWT, getMySellerApplication);
router.post(
  "/",
  verifyJWT,
  validateBody(createSellerApplicationSchema),
  submitSellerApplication
);

router.get("/admin", verifyJWT, requireRole("admin"), adminListApplications);
router.patch(
  "/admin/:id/review",
  verifyJWT,
  requireRole("admin"),
  validateBody(reviewApplicationSchema),
  adminReviewApplication
);

export default router;
