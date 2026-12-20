import { Router } from "express";
import {
  verifyJWT,
  requireRole,
  requireApprovedSeller,
} from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  createOrder,
  createOrderSchema,
  getMyOrders,
  getMySales,
  getOrderById,
  markOrderShipped,
  markOrderDelivered,
  cancelUnpaidOrder,
  requestRefund,
  refundRequestSchema,
  adminListOrders,
  adminRefundOrder,
} from "./order.controller.js";

const router = Router();

router.post("/", verifyJWT, validateBody(createOrderSchema), createOrder);
router.get("/my-orders", verifyJWT, getMyOrders);
router.get("/my-sales", verifyJWT, requireApprovedSeller, getMySales);

// Admin routes
router.get("/admin/all", verifyJWT, requireRole("admin"), adminListOrders);
router.patch(
  "/admin/:id/refund",
  verifyJWT,
  requireRole("admin"),
  adminRefundOrder
);

// Single order & transitions
router.get("/:id", verifyJWT, getOrderById);
router.patch("/:id/ship", verifyJWT, requireApprovedSeller, markOrderShipped);
router.patch("/:id/deliver", verifyJWT, markOrderDelivered);
router.patch("/:id/cancel", verifyJWT, cancelUnpaidOrder);
router.post(
  "/:id/refund-request",
  verifyJWT,
  validateBody(refundRequestSchema),
  requestRefund
);

export default router;
