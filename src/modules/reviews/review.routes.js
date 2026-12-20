import { Router } from "express";
import { verifyJWT, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  createReview,
  createReviewSchema,
  getMyReviews,
  getPublicTestimonials,
  getSellerReviews,
  adminListReviews,
  adminDeleteReview,
} from "./review.controller.js";

const router = Router();

router.get("/public", getPublicTestimonials);
router.get("/seller/:sellerId", getSellerReviews);

router.post("/", verifyJWT, validateBody(createReviewSchema), createReview);
router.get("/my-reviews", verifyJWT, getMyReviews);

router.get("/admin/all", verifyJWT, requireRole("admin"), adminListReviews);
router.delete("/admin/:id", verifyJWT, requireRole("admin"), adminDeleteReview);

export default router;
