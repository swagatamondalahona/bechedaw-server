import mongoose from "mongoose";
import { z } from "zod";
import { User } from "./user.model.js";
import { Listing } from "../listings/listing.model.js";
import { Order } from "../orders/order.model.js";
import { SellerApplication } from "../sellerApplications/sellerApplication.model.js";
import { createNotification } from "../notifications/notification.service.js";

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
  profileImage: z.string().trim().max(1000).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  businessName: z.string().trim().max(120).optional(),
  businessDescription: z.string().trim().max(1000).optional(),
});

export async function getMyProfile(req, res, next) {
  try {
    const user = await User.findById(req.user._id).lean();
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const latestApplication = await SellerApplication.findOne({
      userId: req.user._id,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: {
        ...user,
        id: user._id.toString(),
        profileImage: user.profileImage || user.image || "",
        latestApplication,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateMyProfile(req, res, next) {
  try {
    const allowed = {};
    const fields = ["name", "phone", "address"];
    for (const f of fields) {
      if (req.body[f] !== undefined) allowed[f] = req.body[f];
    }

    if (req.body.profileImage !== undefined) {
      allowed.profileImage = req.body.profileImage;
      allowed.image = req.body.profileImage;
    }

    if (req.user.role === "seller" || req.user.role === "admin") {
      if (req.body.businessName !== undefined) {
        allowed.businessName = req.body.businessName;
      }
      if (req.body.businessDescription !== undefined) {
        allowed.businessDescription = req.body.businessDescription;
      }
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $set: allowed },
      { new: true }
    ).lean();

    res.json({
      success: true,
      message: "Profile updated successfully.",
      data: {
        ...updated,
        id: updated._id.toString(),
        profileImage: updated.profileImage || updated.image || "",
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getWishlist(req, res, next) {
  try {
    const user = await User.findById(req.user._id)
      .populate({
        path: "wishlist",
        match: { isDeleted: { $ne: true } },
        populate: [
          { path: "categoryId", select: "name" },
          { path: "sellerId", select: "name businessName profileImage image" },
        ],
      })
      .lean();

    const items = (user?.wishlist || []).filter(Boolean);
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

export async function toggleWishlist(req, res, next) {
  try {
    const { listingId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(listingId)) {
      return res.status(400).json({ success: false, message: "Invalid listing ID." });
    }

    const listing = await Listing.findById(listingId);
    if (!listing || listing.isDeleted) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    const user = await User.findById(req.user._id);
    const exists = user.wishlist.some((id) => id.toString() === listingId);

    if (exists) {
      user.wishlist = user.wishlist.filter((id) => id.toString() !== listingId);
    } else {
      user.wishlist.push(listing._id);
    }

    await user.save();

    res.json({
      success: true,
      wishlisted: !exists,
      wishlist: user.wishlist,
      message: exists ? "Removed from wishlist." : "Saved to wishlist.",
    });
  } catch (err) {
    next(err);
  }
}

// --- Admin User Management ---

export async function adminListUsers(req, res, next) {
  try {
    const { search = "", banned = "" } = req.query;
    const match = { role: "user" };

    if (search.trim()) {
      const rx = new RegExp(search.trim(), "i");
      match.$or = [{ name: rx }, { email: rx }];
    }
    if (banned === "true") match.isBanned = true;
    if (banned === "false") match.isBanned = { $ne: true };

    const users = await User.aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: "orders",
          localField: "_id",
          foreignField: "buyerId",
          as: "orders",
        },
      },
      {
        $project: {
          name: 1,
          email: 1,
          profileImage: { $ifNull: ["$profileImage", "$image"] },
          phone: 1,
          address: 1,
          role: 1,
          sellerStatus: 1,
          isBanned: 1,
          createdAt: 1,
          orderCount: { $size: "$orders" },
          totalSpent: {
            $sum: {
              $map: {
                input: {
                  $filter: {
                    input: "$orders",
                    as: "o",
                    cond: { $eq: ["$$o.paymentStatus", "paid"] },
                  },
                },
                as: "paidOrder",
                in: "$$paidOrder.amount",
              },
            },
          },
        },
      },
    ]);

    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
}

export async function adminGetUserDetails(req, res, next) {
  try {
    const { id } = req.params;
    const user = await User.findById(id).lean();
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const orders = await Order.find({ buyerId: id })
      .populate("listingId", "title images price")
      .populate("sellerId", "name businessName email")
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: {
        user: {
          ...user,
          profileImage: user.profileImage || user.image || "",
        },
        orders,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function adminToggleBanUser(req, res, next) {
  try {
    const { id } = req.params;
    if (id === req.user.id) {
      return res
        .status(400)
        .json({ success: false, message: "You cannot ban your own account." });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }
    if (user.role === "admin") {
      return res
        .status(403)
        .json({ success: false, message: "Admin accounts cannot be banned." });
    }

    user.isBanned = !user.isBanned;
    await user.save();

    res.json({
      success: true,
      message: user.isBanned
        ? `${user.name} has been banned.`
        : `${user.name} has been unbanned.`,
      data: { _id: user._id, isBanned: user.isBanned },
    });
  } catch (err) {
    next(err);
  }
}

export async function adminPromoteToSeller(req, res, next) {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }
    if (user.role === "admin") {
      return res
        .status(400)
        .json({ success: false, message: "Cannot change an admin's role." });
    }

    user.role = "seller";
    user.sellerStatus = "approved";
    if (!user.businessName) {
      user.businessName = `${user.name}'s Shop`;
    }
    await user.save();

    // Mark any pending application as approved too
    await SellerApplication.updateMany(
      { userId: user._id, status: "pending" },
      {
        $set: {
          status: "approved",
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
        },
      }
    );

    await createNotification({
      userId: user._id,
      title: "Promoted to Verified Seller!",
      message:
        "An administrator promoted your account to a verified Seller. You can now access the Seller Dashboard and publish listings.",
      type: "seller_approved",
      link: "/dashboard/seller",
    });

    res.json({
      success: true,
      message: `${user.name} has been promoted to an approved Seller.`,
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

// --- Admin Seller Management ---

export async function adminListSellers(req, res, next) {
  try {
    const { status = "", search = "" } = req.query;
    const match = { role: "seller" };

    if (["pending", "approved", "rejected"].includes(status)) {
      match.sellerStatus = status;
    }
    if (search.trim()) {
      const rx = new RegExp(search.trim(), "i");
      match.$or = [{ name: rx }, { email: rx }, { businessName: rx }];
    }

    const sellers = await User.aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: "listings",
          let: { sid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$sellerId", "$$sid"] },
                isDeleted: { $ne: true },
              },
            },
          ],
          as: "listings",
        },
      },
      {
        $lookup: {
          from: "orders",
          localField: "_id",
          foreignField: "sellerId",
          as: "sales",
        },
      },
      {
        $lookup: {
          from: "sellerApplications",
          let: { uid: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$userId", "$$uid"] } } },
            { $sort: { createdAt: -1 } },
            { $limit: 1 },
          ],
          as: "latestApp",
        },
      },
      {
        $project: {
          name: 1,
          email: 1,
          profileImage: { $ifNull: ["$profileImage", "$image"] },
          phone: 1,
          address: 1,
          role: 1,
          sellerStatus: 1,
          businessName: 1,
          businessDescription: 1,
          isBanned: 1,
          createdAt: 1,
          listingCount: { $size: "$listings" },
          salesCount: { $size: "$sales" },
          totalRevenue: {
            $sum: {
              $map: {
                input: {
                  $filter: {
                    input: "$sales",
                    as: "s",
                    cond: { $eq: ["$$s.paymentStatus", "paid"] },
                  },
                },
                as: "paidSale",
                in: "$$paidSale.amount",
              },
            },
          },
          latestApplication: { $arrayElemAt: ["$latestApp", 0] },
        },
      },
    ]);

    res.json({ success: true, data: sellers });
  } catch (err) {
    next(err);
  }
}

export async function adminGetSellerDetails(req, res, next) {
  try {
    const { id } = req.params;
    const seller = await User.findById(id).lean();
    if (!seller) {
      return res.status(404).json({ success: false, message: "Seller not found." });
    }

    const [listings, sales, applications] = await Promise.all([
      Listing.find({ sellerId: id, isDeleted: { $ne: true } })
        .populate("categoryId", "name")
        .sort({ createdAt: -1 })
        .lean(),
      Order.find({ sellerId: id })
        .populate("buyerId", "name email")
        .populate("listingId", "title price images")
        .sort({ createdAt: -1 })
        .lean(),
      SellerApplication.find({ userId: id }).sort({ createdAt: -1 }).lean(),
    ]);

    res.json({
      success: true,
      data: {
        seller: {
          ...seller,
          profileImage: seller.profileImage || seller.image || "",
        },
        listings,
        sales,
        applications,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function adminUpdateSellerStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { sellerStatus, reason = "" } = req.body;

    if (!["approved", "rejected", "pending"].includes(sellerStatus)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid sellerStatus value." });
    }

    const seller = await User.findById(id);
    if (!seller) {
      return res.status(404).json({ success: false, message: "Seller not found." });
    }

    seller.sellerStatus = sellerStatus;
    if (sellerStatus === "approved") {
      seller.role = "seller";
    }
    await seller.save();

    // Sync pending applications
    if (sellerStatus === "approved" || sellerStatus === "rejected") {
      await SellerApplication.updateMany(
        { userId: seller._id, status: "pending" },
        {
          $set: {
            status: sellerStatus,
            rejectionReason: sellerStatus === "rejected" ? reason : "",
            reviewedBy: req.user._id,
            reviewedAt: new Date(),
          },
        }
      );

      await createNotification({
        userId: seller._id,
        title:
          sellerStatus === "approved"
            ? "Seller Account Approved!"
            : "Seller Application Rejected",
        message:
          sellerStatus === "approved"
            ? "Congratulations! Your seller account is now verified. You can start creating listings."
            : reason ||
              "Your seller application was rejected by an administrator. Please review your details.",
        type: sellerStatus === "approved" ? "seller_approved" : "seller_rejected",
        link:
          sellerStatus === "approved"
            ? "/dashboard/seller"
            : "/dashboard/user/become-seller",
      });
    }

    res.json({
      success: true,
      message: `Seller status updated to ${sellerStatus}.`,
      data: seller,
    });
  } catch (err) {
    next(err);
  }
}
