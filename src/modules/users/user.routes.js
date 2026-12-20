import { Router } from "express";
import { verifyJWT, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  getMyProfile,
  updateMyProfile,
  updateProfileSchema,
  getWishlist,
  toggleWishlist,
  adminListUsers,
  adminGetUserDetails,
  adminToggleBanUser,
  adminPromoteToSeller,
  adminListSellers,
  adminGetSellerDetails,
  adminUpdateSellerStatus,
} from "./user.controller.js";

const router = Router();

// Authenticated user self routes
router.get("/me", verifyJWT, getMyProfile);
router.patch("/me", verifyJWT, validateBody(updateProfileSchema), updateMyProfile);
router.get("/wishlist", verifyJWT, getWishlist);
router.post("/wishlist/:listingId", verifyJWT, toggleWishlist);

// Admin user & seller management
router.get("/admin/users", verifyJWT, requireRole("admin"), adminListUsers);
router.get("/admin/users/:id", verifyJWT, requireRole("admin"), adminGetUserDetails);
router.patch(
  "/admin/users/:id/ban",
  verifyJWT,
  requireRole("admin"),
  adminToggleBanUser
);
router.patch(
  "/admin/users/:id/promote",
  verifyJWT,
  requireRole("admin"),
  adminPromoteToSeller
);

router.get("/admin/sellers", verifyJWT, requireRole("admin"), adminListSellers);
router.get(
  "/admin/sellers/:id",
  verifyJWT,
  requireRole("admin"),
  adminGetSellerDetails
);
router.patch(
  "/admin/sellers/:id/status",
  verifyJWT,
  requireRole("admin"),
  adminUpdateSellerStatus
);

export default router;
