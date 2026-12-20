import mongoose from "mongoose";
import { z } from "zod";
import { Review } from "./review.model.js";
import { Order } from "../orders/order.model.js";

export const createReviewSchema = z.object({
  orderId: z.string().trim().min(1, "Order ID is required"),
  rating: z.coerce
    .number()
    .int()
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  comment: z
    .string()
    .trim()
    .min(5, "Please write at least 5 characters for your review")
    .max(1000),
});

export async function createReview(req, res, next) {
  try {
    const { orderId, rating, comment } = req.body;
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ success: false, message: "Invalid order ID." });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }

    if (order.buyerId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: "You can only review orders you purchased.",
      });
    }

    if (order.status !== "delivered") {
      return res.status(400).json({
        success: false,
        message: "Reviews can only be submitted after the order is delivered.",
      });
    }

    const existing = await Review.findOne({ orderId: order._id });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: "You have already submitted a review for this order.",
      });
    }

    const review = await Review.create({
      orderId: order._id,
      reviewerId: req.user._id,
      sellerId: order.sellerId,
      listingId: order.listingId,
      rating,
      comment,
    });

    res.status(201).json({
      success: true,
      message: "Thank you! Your review has been published.",
      data: review,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyReviews(req, res, next) {
  try {
    const [reviews, deliveredOrders] = await Promise.all([
      Review.find({ reviewerId: req.user._id })
        .populate("sellerId", "name businessName profileImage image")
        .populate("listingId", "title images price")
        .sort({ createdAt: -1 })
        .lean(),
      Order.find({ buyerId: req.user._id, status: "delivered" })
        .populate("sellerId", "name businessName")
        .populate("listingId", "title images price")
        .sort({ updatedAt: -1 })
        .lean(),
    ]);

    const reviewedOrderIds = new Set(reviews.map((r) => r.orderId.toString()));
    const pendingReviewOrders = deliveredOrders.filter(
      (o) => !reviewedOrderIds.has(o._id.toString())
    );

    res.json({
      success: true,
      data: reviews,
      pendingReviewOrders,
    });
  } catch (err) {
    next(err);
  }
}

export async function getPublicTestimonials(_req, res, next) {
  try {
    const reviews = await Review.find({ rating: { $gte: 4 } })
      .populate("reviewerId", "name profileImage image address")
      .populate("listingId", "title")
      .populate("sellerId", "name businessName")
      .sort({ rating: -1, createdAt: -1 })
      .limit(6)
      .lean();

    res.json({ success: true, data: reviews });
  } catch (err) {
    next(err);
  }
}

export async function getSellerReviews(req, res, next) {
  try {
    const { sellerId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sellerId)) {
      return res.status(400).json({ success: false, message: "Invalid seller ID." });
    }

    const [reviews, stats] = await Promise.all([
      Review.find({ sellerId })
        .populate("reviewerId", "name profileImage image")
        .populate("listingId", "title images")
        .sort({ createdAt: -1 })
        .lean(),
      Review.aggregate([
        { $match: { sellerId: new mongoose.Types.ObjectId(sellerId) } },
        {
          $group: {
            _id: "$sellerId",
            averageRating: { $avg: "$rating" },
            totalReviews: { $sum: 1 },
          },
        },
      ]),
    ]);

    res.json({
      success: true,
      data: reviews,
      stats: stats[0]
        ? {
            averageRating: Number(stats[0].averageRating.toFixed(1)),
            totalReviews: stats[0].totalReviews,
          }
        : { averageRating: 0, totalReviews: 0 },
    });
  } catch (err) {
    next(err);
  }
}

export async function adminListReviews(req, res, next) {
  try {
    const reviews = await Review.find()
      .populate("reviewerId", "name email profileImage image")
      .populate("sellerId", "name businessName email")
      .populate("listingId", "title")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, data: reviews });
  } catch (err) {
    next(err);
  }
}

export async function adminDeleteReview(req, res, next) {
  try {
    const deleted = await Review.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Review not found." });
    }
    res.json({ success: true, message: "Review removed successfully." });
  } catch (err) {
    next(err);
  }
}
