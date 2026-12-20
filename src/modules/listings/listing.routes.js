import { Router } from "express";
import {
  verifyJWT,
  optionalAuth,
  requireRole,
  requireApprovedSeller,
} from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  listPublicListings,
  getFeaturedListings,
  getListingById,
  getMyListings,
  createListing,
  updateListing,
  deleteListing,
  adminListAllListings,
  adminModerateListing,
  adminToggleFeatureListing,
  adminRemoveListing,
  createListingSchema,
  updateListingSchema,
  moderateListingSchema,
} from "./listing.controller.js";

const router = Router();

// Public routes
router.get("/", listPublicListings);
router.get("/featured", getFeaturedListings);

// Seller routes (strictly approved sellers only)
router.get("/seller/me", verifyJWT, requireApprovedSeller, getMyListings);
router.post(
  "/",
  verifyJWT,
  requireApprovedSeller,
  validateBody(createListingSchema),
  createListing
);
router.patch(
  "/:id",
  verifyJWT,
  requireApprovedSeller,
  validateBody(updateListingSchema),
  updateListing
);
router.delete("/:id", verifyJWT, requireApprovedSeller, deleteListing);

// Admin routes
router.get("/admin/all", verifyJWT, requireRole("admin"), adminListAllListings);
router.patch(
  "/admin/:id/moderate",
  verifyJWT,
  requireRole("admin"),
  validateBody(moderateListingSchema),
  adminModerateListing
);
router.patch(
  "/admin/:id/feature",
  verifyJWT,
  requireRole("admin"),
  adminToggleFeatureListing
);
router.delete(
  "/admin/:id",
  verifyJWT,
  requireRole("admin"),
  adminRemoveListing
);

// Public single listing (with optionalAuth so owner/admin can preview pending)
router.get("/:id", optionalAuth, getListingById);

export default router;
