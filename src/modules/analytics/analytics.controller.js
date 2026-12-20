import mongoose from "mongoose";
import { User } from "../users/user.model.js";
import { Listing } from "../listings/listing.model.js";
import { Order } from "../orders/order.model.js";
import { Review } from "../reviews/review.model.js";
import { SellerApplication } from "../sellerApplications/sellerApplication.model.js";

// Challenge 4: All dashboard statistics powered strictly by MongoDB Aggregation Pipelines

export async function getUserAnalytics(req, res, next) {
  try {
    const buyerId = new mongoose.Types.ObjectId(req.user.id);

    const [orderStats, userWishlistAgg, recentOrders, recentReviews] =
      await Promise.all([
        Order.aggregate([
          { $match: { buyerId } },
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              totalSpent: {
                $sum: {
                  $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
                },
              },
              deliveredOrders: {
                $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] },
              },
            },
          },
        ]),
        User.aggregate([
          { $match: { _id: buyerId } },
          {
            $project: {
              wishlistCount: { $size: { $ifNull: ["$wishlist", []] } },
            },
          },
        ]),
        Order.aggregate([
          { $match: { buyerId } },
          { $sort: { createdAt: -1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: "users",
              localField: "sellerId",
              foreignField: "_id",
              as: "seller",
            },
          },
          {
            $project: {
              amount: 1,
              status: 1,
              paymentStatus: 1,
              listingSnapshot: 1,
              createdAt: 1,
              sellerName: {
                $ifNull: [
                  { $arrayElemAt: ["$seller.businessName", 0] },
                  { $arrayElemAt: ["$seller.name", 0] },
                ],
              },
            },
          },
        ]),
        Review.aggregate([
          { $match: { reviewerId: buyerId } },
          { $sort: { createdAt: -1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: "listings",
              localField: "listingId",
              foreignField: "_id",
              as: "listing",
            },
          },
          {
            $project: {
              rating: 1,
              comment: 1,
              createdAt: 1,
              listingTitle: { $arrayElemAt: ["$listing.title", 0] },
            },
          },
        ]),
      ]);

    const summary = orderStats[0] || {
      totalOrders: 0,
      totalSpent: 0,
      deliveredOrders: 0,
    };

    res.json({
      success: true,
      data: {
        totalOrders: summary.totalOrders,
        totalAmountSpent: summary.totalSpent,
        deliveredOrders: summary.deliveredOrders,
        wishlistCount: userWishlistAgg[0]?.wishlistCount || 0,
        recentOrders,
        recentReviews,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getSellerAnalytics(req, res, next) {
  try {
    const sellerId = new mongoose.Types.ObjectId(req.user.id);

    const [
      listingDistAgg,
      salesStatsAgg,
      monthlyRevenueAgg,
      recentOrders,
      ratingAgg,
    ] = await Promise.all([
      Listing.aggregate([
        { $match: { sellerId, isDeleted: { $ne: true } } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            totalViews: { $sum: "$views" },
          },
        },
      ]),
      Order.aggregate([
        { $match: { sellerId } },
        {
          $group: {
            _id: null,
            totalOrdersReceived: { $sum: 1 },
            totalSalesRevenue: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
              },
            },
            pendingShipments: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$paymentStatus", "paid"] },
                      { $eq: ["$status", "confirmed"] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      Order.aggregate([
        { $match: { sellerId, paymentStatus: "paid" } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            revenue: { $sum: "$amount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            revenue: 1,
            orders: 1,
          },
        },
      ]),
      Order.aggregate([
        { $match: { sellerId } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: "users",
            localField: "buyerId",
            foreignField: "_id",
            as: "buyer",
          },
        },
        {
          $project: {
            amount: 1,
            status: 1,
            paymentStatus: 1,
            listingSnapshot: 1,
            createdAt: 1,
            buyerName: { $arrayElemAt: ["$buyer.name", 0] },
            buyerEmail: { $arrayElemAt: ["$buyer.email", 0] },
          },
        },
      ]),
      Review.aggregate([
        { $match: { sellerId } },
        {
          $group: {
            _id: null,
            averageRating: { $avg: "$rating" },
            totalReviews: { $sum: 1 },
          },
        },
      ]),
    ]);

    const listingCounts = {
      active: 0,
      pending: 0,
      sold: 0,
      rejected: 0,
      total: 0,
      totalViews: 0,
    };
    for (const row of listingDistAgg) {
      if (row._id === "active" || row._id === "approved") {
        listingCounts.active += row.count;
      } else if (row._id === "pending") {
        listingCounts.pending += row.count;
      } else if (row._id === "sold") {
        listingCounts.sold += row.count;
      } else if (row._id === "rejected") {
        listingCounts.rejected += row.count;
      }
      listingCounts.total += row.count;
      listingCounts.totalViews += row.totalViews || 0;
    }

    const sales = salesStatsAgg[0] || {
      totalOrdersReceived: 0,
      totalSalesRevenue: 0,
      pendingShipments: 0,
    };

    res.json({
      success: true,
      data: {
        listings: listingCounts,
        totalOrdersReceived: sales.totalOrdersReceived,
        totalSalesRevenue: sales.totalSalesRevenue,
        pendingShipments: sales.pendingShipments,
        averageRating: Number((ratingAgg[0]?.averageRating || 0).toFixed(1)),
        totalReviews: ratingAgg[0]?.totalReviews || 0,
        monthlyRevenueTrends: monthlyRevenueAgg,
        recentOrders,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminAnalytics(_req, res, next) {
  try {
    const [
      userRolesAgg,
      listingStatusAgg,
      orderRevenueAgg,
      monthlyListingTrends,
      monthlyOrderTrends,
      popularCategories,
      sellerApplicationsAgg,
      sellerPerformanceTop,
    ] = await Promise.all([
      User.aggregate([
        {
          $group: {
            _id: { role: "$role", sellerStatus: "$sellerStatus" },
            count: { $sum: 1 },
          },
        },
      ]),
      Listing.aggregate([
        { $match: { isDeleted: { $ne: true } } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalRevenue: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
              },
            },
            paidOrders: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] },
            },
          },
        },
      ]),
      Listing.aggregate([
        { $match: { isDeleted: { $ne: true } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            listings: { $sum: 1 },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            listings: 1,
          },
        },
      ]),
      Order.aggregate([
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            orders: { $sum: 1 },
            revenue: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
              },
            },
          },
        },
        { $sort: { "_id.year": 1, "_id.month": 1 } },
        {
          $project: {
            _id: 0,
            month: {
              $concat: [
                { $toString: "$_id.year" },
                "-",
                {
                  $cond: [
                    { $lt: ["$_id.month", 10] },
                    { $concat: ["0", { $toString: "$_id.month" }] },
                    { $toString: "$_id.month" },
                  ],
                },
              ],
            },
            orders: 1,
            revenue: 1,
          },
        },
      ]),
      Listing.aggregate([
        { $match: { isDeleted: { $ne: true } } },
        {
          $group: {
            _id: "$categoryId",
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 8 },
        {
          $lookup: {
            from: "categories",
            localField: "_id",
            foreignField: "_id",
            as: "category",
          },
        },
        {
          $project: {
            _id: 0,
            categoryId: "$_id",
            name: {
              $ifNull: [{ $arrayElemAt: ["$category.name", 0] }, "Other"],
            },
            count: 1,
          },
        },
      ]),
      SellerApplication.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]),
      Order.aggregate([
        { $match: { paymentStatus: "paid" } },
        {
          $group: {
            _id: "$sellerId",
            orders: { $sum: 1 },
            revenue: { $sum: "$amount" },
          },
        },
        { $sort: { revenue: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: "users",
            localField: "_id",
            foreignField: "_id",
            as: "seller",
          },
        },
        {
          $project: {
            _id: 0,
            sellerId: "$_id",
            name: {
              $ifNull: [
                { $arrayElemAt: ["$seller.businessName", 0] },
                { $arrayElemAt: ["$seller.name", 0] },
              ],
            },
            orders: 1,
            revenue: 1,
          },
        },
      ]),
    ]);

    let totalUsers = 0;
    let approvedSellers = 0;
    let pendingSellers = 0;
    let rejectedSellers = 0;

    for (const row of userRolesAgg) {
      if (row._id.role === "user") totalUsers += row.count;
      else if (row._id.role === "seller") {
        if (row._id.sellerStatus === "approved") approvedSellers += row.count;
        else if (row._id.sellerStatus === "pending") pendingSellers += row.count;
        else if (row._id.sellerStatus === "rejected") rejectedSellers += row.count;
      }
    }

    const listingDistribution = {
      active: 0,
      pending: 0,
      sold: 0,
      rejected: 0,
      total: 0,
    };
    for (const row of listingStatusAgg) {
      if (row._id === "active" || row._id === "approved") {
        listingDistribution.active += row.count;
      } else if (row._id === "pending") listingDistribution.pending += row.count;
      else if (row._id === "sold") listingDistribution.sold += row.count;
      else if (row._id === "rejected") listingDistribution.rejected += row.count;
      listingDistribution.total += row.count;
    }

    const applicationStats = { pending: 0, approved: 0, rejected: 0 };
    for (const row of sellerApplicationsAgg) {
      if (applicationStats[row._id] !== undefined) {
        applicationStats[row._id] = row.count;
      }
    }

    // Merge monthly listing & order trends by month key
    const monthMap = new Map();
    for (const item of monthlyListingTrends) {
      monthMap.set(item.month, {
        month: item.month,
        listings: item.listings,
        orders: 0,
        revenue: 0,
      });
    }
    for (const item of monthlyOrderTrends) {
      const existing = monthMap.get(item.month) || {
        month: item.month,
        listings: 0,
        orders: 0,
        revenue: 0,
      };
      existing.orders = item.orders;
      existing.revenue = item.revenue;
      monthMap.set(item.month, existing);
    }
    const monthlyTrends = Array.from(monthMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    );

    const orderSummary = orderRevenueAgg[0] || {
      totalOrders: 0,
      totalRevenue: 0,
      paidOrders: 0,
    };

    res.json({
      success: true,
      data: {
        totalUsers,
        sellers: {
          total: approvedSellers + pendingSellers,
          approved: approvedSellers,
          pending: pendingSellers,
          rejected: rejectedSellers,
        },
        listings: listingDistribution,
        totalOrders: orderSummary.totalOrders,
        paidOrders: orderSummary.paidOrders,
        totalRevenue: orderSummary.totalRevenue,
        monthlyTrends,
        popularCategories,
        sellerApplications: applicationStats,
        topSellers: sellerPerformanceTop,
      },
    });
  } catch (err) {
    next(err);
  }
}
