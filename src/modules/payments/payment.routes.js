import { Router } from "express";
import {
  verifyJWT,
  requireRole,
  requireApprovedSeller,
} from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  createCheckoutSession,
  createCheckoutSchema,
  verifyCheckoutSession,
  verifySessionSchema,
  getMyPayments,
  getSellerPayments,
  adminListTransactions,
} from "./payment.controller.js";

const router = Router();

router.post(
  "/create-checkout-session",
  verifyJWT,
  validateBody(createCheckoutSchema),
  createCheckoutSession
);
router.post(
  "/verify-session",
  verifyJWT,
  validateBody(verifySessionSchema),
  verifyCheckoutSession
);

router.get("/my-payments", verifyJWT, getMyPayments);
router.get(
  "/seller-payments",
  verifyJWT,
  requireApprovedSeller,
  getSellerPayments
);
router.get("/admin/all", verifyJWT, requireRole("admin"), adminListTransactions);

export default router;
