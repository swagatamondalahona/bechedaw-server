import crypto from "crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { Payment } from "./payment.model.js";
import { Order } from "../orders/order.model.js";
import { Listing } from "../listings/listing.model.js";
import { getStripe } from "../../config/stripe.js";
import { env } from "../../config/env.js";
import { createNotification } from "../notifications/notification.service.js";

export const createCheckoutSchema = z.object({
  orderId: z.string().trim().min(1, "Order ID is required"),
});

export const verifySessionSchema = z.object({
  sessionId: z.string().trim().min(5, "Stripe session ID is required"),
});

function generateTransactionId() {
  const randomPart = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `BCH-${Date.now()}-${randomPart}`;
}

export async function createCheckoutSession(req, res, next) {
  try {
    const stripe = getStripe();
    if (!stripe) {
      return res.status(503).json({
        success: false,
        message:
          "Stripe payment gateway is not configured on the server yet. Please add STRIPE_SECRET_KEY.",
      });
    }

    const { orderId } = req.body;
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ success: false, message: "Invalid order ID." });
    }

    // Retrieve authoritative order & listing from DB (never trust frontend amounts)
    const order = await Order.findById(orderId).populate("listingId");
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    if (order.buyerId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "You can only pay for your own orders.",
      });
    }

    if (["cancelled", "refunded"].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot initiate payment for a cancelled or refunded order.",
      });
    }

    if (order.paymentStatus === "paid") {
      return res.status(409).json({
        success: false,
        message: "This order has already been paid.",
      });
    }

    // Prevent duplicate payment processing
    const existingPaidPayment = await Payment.findOne({
      orderId: order._id,
      status: "paid",
    }).lean();
    if (existingPaidPayment) {
      return res.status(409).json({
        success: false,
        message: "A successful payment already exists for this order.",
      });
    }

    // Verify listing is still available
    const listing = await Listing.findById(order.listingId?._id || order.listingId);
    if (!listing || listing.isDeleted || !["active", "approved"].includes(listing.status)) {
      return res.status(400).json({
        success: false,
        message: "This listing is no longer available for purchase.",
      });
    }

    // Always use DB listing price as authoritative final amount
    const authoritativeAmount = listing.price;
    if (order.amount !== authoritativeAmount) {
      order.amount = authoritativeAmount;
      await order.save();
    }

    const transactionId = generateTransactionId();
    const productImages = (listing.images || [])
      .filter((img) => /^https?:\/\//i.test(img))
      .slice(0, 1);

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      customer_email: req.user.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "bdt",
            unit_amount: Math.round(authoritativeAmount * 100),
            product_data: {
              name: listing.title,
              description: `Condition: ${listing.condition} | Location: ${listing.location}`,
              ...(productImages.length > 0 ? { images: productImages } : {}),
            },
          },
        },
      ],
      metadata: {
        orderId: order._id.toString(),
        buyerId: req.user.id,
        sellerId: order.sellerId.toString(),
        listingId: listing._id.toString(),
        transactionId,
      },
      success_url: `${env.clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.clientUrl}/payment/cancel?orderId=${order._id.toString()}`,
    });

    await Payment.create({
      orderId: order._id,
      buyerId: order.buyerId,
      sellerId: order.sellerId,
      transactionId,
      stripeSessionId: session.id,
      amount: authoritativeAmount,
      method: "stripe",
      status: "pending",
      gatewayResponse: {
        sessionId: session.id,
        currency: "bdt",
      },
    });

    res.json({
      success: true,
      data: {
        checkoutUrl: session.url,
        sessionId: session.id,
        transactionId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyCheckoutSession(req, res, next) {
  try {
    const stripe = getStripe();
    if (!stripe) {
      return res.status(503).json({
        success: false,
        message: "Stripe is not configured on the server.",
      });
    }

    const { sessionId } = req.body;
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (!session) {
      return res
        .status(404)
        .json({ success: false, message: "Payment session not found." });
    }

    const orderId = session.metadata?.orderId;
    const buyerId = session.metadata?.buyerId;

    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid payment metadata." });
    }

    if (buyerId !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to verify this payment.",
      });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    // Idempotent handling: if already paid, return success cleanly without double-writing
    if (order.paymentStatus === "paid") {
      const existingPayment = await Payment.findOne({
        orderId: order._id,
        status: "paid",
      }).lean();

      return res.json({
        success: true,
        alreadyVerified: true,
        message: "Payment already verified.",
        data: { order, payment: existingPayment },
      });
    }

    if (session.payment_status !== "paid") {
      await Payment.updateOne(
        { stripeSessionId: session.id },
        {
          $set: {
            status: "failed",
            gatewayResponse: {
              id: session.id,
              payment_status: session.payment_status,
              status: session.status,
            },
          },
        }
      );

      return res.status(400).json({
        success: false,
        message: "Payment has not been completed yet.",
      });
    }

    // Verify amount matches authoritative order amount (in paisa)
    const expectedPaisa = Math.round(order.amount * 100);
    if (session.amount_total !== expectedPaisa) {
      return res.status(400).json({
        success: false,
        message: "Payment amount verification mismatch.",
      });
    }

    // Update or create paid payment record
    let payment = await Payment.findOne({ stripeSessionId: session.id });
    if (payment) {
      payment.status = "paid";
      payment.gatewayResponse = {
        id: session.id,
        payment_intent: session.payment_intent,
        payment_status: session.payment_status,
        amount_total: session.amount_total,
        currency: session.currency,
        customer_email: session.customer_email,
      };
      await payment.save();
    } else {
      payment = await Payment.create({
        orderId: order._id,
        buyerId: order.buyerId,
        sellerId: order.sellerId,
        transactionId: session.metadata?.transactionId || generateTransactionId(),
        stripeSessionId: session.id,
        amount: order.amount,
        method: "stripe",
        status: "paid",
        gatewayResponse: {
          id: session.id,
          payment_intent: session.payment_intent,
          payment_status: session.payment_status,
          amount_total: session.amount_total,
          currency: session.currency,
        },
      });
    }

    // Mark order paid & confirmed
    order.paymentStatus = "paid";
    order.status = "confirmed";
    order.timeline.push({
      status: "confirmed",
      note: `Payment verified via Stripe (Txn: ${payment.transactionId}).`,
      at: new Date(),
    });
    await order.save();

    // Mark listing as sold
    await Listing.updateOne(
      { _id: order.listingId },
      { $set: { status: "sold", isFeatured: false } }
    );

    // Notify buyer and seller
    await Promise.all([
      createNotification({
        userId: order.buyerId,
        title: "Payment Successful!",
        message: `Your payment of BDT ${order.amount.toLocaleString()} for "${order.listingSnapshot?.title}" was confirmed.`,
        type: "payment_success",
        link: `/dashboard/user/orders/${order._id}`,
      }),
      createNotification({
        userId: order.sellerId,
        title: "New Paid Order Received!",
        message: `Your listing "${order.listingSnapshot?.title}" has been purchased! Please prepare shipment.`,
        type: "order_placed",
        link: "/dashboard/seller/sales",
      }),
    ]);

    res.json({
      success: true,
      message: "Payment verified and order confirmed!",
      data: { order, payment },
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyPayments(req, res, next) {
  try {
    const payments = await Payment.find({ buyerId: req.user._id })
      .populate("orderId", "status listingSnapshot createdAt")
      .populate("sellerId", "name businessName email")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, data: payments });
  } catch (err) {
    next(err);
  }
}

export async function getSellerPayments(req, res, next) {
  try {
    const payments = await Payment.find({ sellerId: req.user._id })
      .populate("orderId", "status listingSnapshot createdAt")
      .populate("buyerId", "name email")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, data: payments });
  } catch (err) {
    next(err);
  }
}

export async function adminListTransactions(req, res, next) {
  try {
    const { status = "", search = "" } = req.query;
    const filter = {};
    if (["pending", "paid", "failed", "refunded"].includes(status)) {
      filter.status = status;
    }
    if (search.trim()) {
      filter.transactionId = new RegExp(search.trim(), "i");
    }

    const [transactions, revenueAgg] = await Promise.all([
      Payment.find(filter)
        .populate("orderId", "status listingSnapshot")
        .populate("buyerId", "name email")
        .populate("sellerId", "name businessName email")
        .sort({ createdAt: -1 })
        .lean(),
      Payment.aggregate([
        {
          $group: {
            _id: "$status",
            totalAmount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const summary = {
      paidRevenue: 0,
      paidCount: 0,
      refundedAmount: 0,
      pendingCount: 0,
      failedCount: 0,
    };
    for (const row of revenueAgg) {
      if (row._id === "paid") {
        summary.paidRevenue = row.totalAmount;
        summary.paidCount = row.count;
      } else if (row._id === "refunded") {
        summary.refundedAmount = row.totalAmount;
      } else if (row._id === "pending") {
        summary.pendingCount = row.count;
      } else if (row._id === "failed") {
        summary.failedCount = row.count;
      }
    }

    res.json({ success: true, data: transactions, summary });
  } catch (err) {
    next(err);
  }
}
