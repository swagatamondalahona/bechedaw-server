import mongoose from "mongoose";
import { z } from "zod";
import { Listing } from "./listing.model.js";
import { Category } from "../categories/category.model.js";
import { Order } from "../orders/order.model.js";
import { Review } from "../reviews/review.model.js";
import { createNotification } from "../notifications/notification.service.js";

export const createListingSchema = z.object({
  title: z.string().trim().min(4, "Title must be at least 4 characters").max(140),
  description: z
    .string()
    .trim()
    .min(15, "Description must be at least 15 characters")
    .max(3000),
  price: z.coerce
    .number({ invalid_type_error: "Price must be a valid number" })
    .positive("Price must be greater than 0")
    .max(100000000),
  categoryId: z.string().trim().min(1, "Category is required"),
  condition: z.enum(["new", "like-new", "used", "refurbished"]),
  location: z.string().trim().min(2, "Location is required").max(120),
  images: z
    .array(z.string().trim().min(5, "Invalid image URL"))
    .min(1, "Please upload at least one image")
    .max(6, "Maximum 6 images allowed"),
});

export const updateListingSchema = createListingSchema.partial();

export const moderateListingSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  rejectionReason: z.string().trim().max(500).optional().default(""),
});

// Challenge 2: Advanced Search, Filtering, Sorting, and Pagination (MongoDB backend queries)
export async function listPublicListings(req, res, next) {
  try {
    const {
      search = "",
      category = "",
      minPrice = "",
      maxPrice = "",
      condition = "",
      location = "",
      featured = "",
      sort = "newest",
      page = "1",
      limit = "8",
      sellerId = "",
    } = req.query;

    const filter = {
      status: { $in: ["active", "approved"] },
      isDeleted: { $ne: true },
    };

    if (search.trim()) {
      const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ title: rx }, { description: rx }];
    }

    if (category.trim()) {
      if (mongoose.Types.ObjectId.isValid(category.trim())) {
        filter.categoryId = new mongoose.Types.ObjectId(category.trim());
      } else {
        const matchedCat = await Category.findOne({
          name: new RegExp(`^${category.trim()}$`, "i"),
        }).lean();
        if (matchedCat) {
          filter.categoryId = matchedCat._id;
        } else {
          return res.json({
            success: true,
            data: [],
            pagination: { total: 0, page: 1, limit: 8, totalPages: 0 },
          });
        }
      }
    }

    if (minPrice !== "" || maxPrice !== "") {
      filter.price = {};
      if (minPrice !== "" && !Number.isNaN(Number(minPrice))) {
        filter.price.$gte = Number(minPrice);
      }
      if (maxPrice !== "" && !Number.isNaN(Number(maxPrice))) {
        filter.price.$lte = Number(maxPrice);
      }
      if (Object.keys(filter.price).length === 0) delete filter.price;
    }

    if (
      condition.trim() &&
      ["new", "like-new", "used", "refurbished"].includes(condition.trim())
    ) {
      filter.condition = condition.trim();
    }

    if (location.trim()) {
      filter.location = new RegExp(
        location.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
    }

    if (featured === "true") {
      filter.isFeatured = true;
    }

    if (sellerId.trim() && mongoose.Types.ObjectId.isValid(sellerId.trim())) {
      filter.sellerId = new mongoose.Types.ObjectId(sellerId.trim());
    }

    let sortObj = { createdAt: -1 };
    if (sort === "price_asc") sortObj = { price: 1, createdAt: -1 };
    else if (sort === "price_desc") sortObj = { price: -1, createdAt: -1 };
    else if (sort === "popular") sortObj = { views: -1, createdAt: -1 };
    else if (sort === "newest") sortObj = { createdAt: -1 };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(48, Math.max(1, parseInt(limit, 10) || 8));
    const skip = (pageNum - 1) * limitNum;

    const [items, total, locations] = await Promise.all([
      Listing.find(filter)
        .populate("categoryId", "name")
        .populate("sellerId", "name businessName profileImage image sellerStatus")
        .sort(sortObj)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Listing.countDocuments(filter),
      Listing.distinct("location", {
        status: { $in: ["active", "approved"] },
        isDeleted: { $ne: true },
      }),
    ]);

    res.json({
      success: true,
      data: items,
      locations: locations.filter(Boolean).sort(),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getFeaturedListings(_req, res, next) {
  try {
    let items = await Listing.find({
      status: { $in: ["active", "approved"] },
      isFeatured: true,
      isDeleted: { $ne: true },
    })
      .populate("categoryId", "name")
      .populate("sellerId", "name businessName profileImage image")
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    if (items.length === 0) {
      items = await Listing.find({
        status: { $in: ["active", "approved"] },
        isDeleted: { $ne: true },
      })
        .populate("categoryId", "name")
        .populate("sellerId", "name businessName profileImage image")
        .sort({ views: -1, createdAt: -1 })
        .limit(8)
        .lean();
    }

    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

export async function getListingById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid listing ID." });
    }

    const listing = await Listing.findById(id)
      .populate("categoryId", "name description")
      .populate(
        "sellerId",
        "name businessName businessDescription profileImage image address phone sellerStatus createdAt"
      )
      .lean();

    if (!listing || listing.isDeleted) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    const isPublic = ["active", "approved", "sold"].includes(listing.status);
    const isOwnerOrAdmin =
      req.user &&
      (req.user.role === "admin" ||
        req.user.id === listing.sellerId?._id?.toString());

    if (!isPublic && !isOwnerOrAdmin) {
      return res.status(404).json({
        success: false,
        message: "This listing is currently unavailable or awaiting approval.",
      });
    }

    // Increment view counter for public listings
    if (isPublic) {
      await Listing.updateOne({ _id: listing._id }, { $inc: { views: 1 } });
      listing.views = (listing.views || 0) + 1;
    }

    // Seller rating summary + reviews + related listings
    const sellerObjId = listing.sellerId?._id;
    const [sellerStats, sellerReviews, related] = await Promise.all([
      sellerObjId
        ? Review.aggregate([
            { $match: { sellerId: sellerObjId } },
            {
              $group: {
                _id: "$sellerId",
                averageRating: { $avg: "$rating" },
                totalReviews: { $sum: 1 },
              },
            },
          ])
        : [],
      sellerObjId
        ? Review.find({ sellerId: sellerObjId })
            .populate("reviewerId", "name profileImage image")
            .populate("listingId", "title")
            .sort({ createdAt: -1 })
            .limit(6)
            .lean()
        : [],
      Listing.find({
        _id: { $ne: listing._id },
        categoryId: listing.categoryId?._id || listing.categoryId,
        status: { $in: ["active", "approved"] },
        isDeleted: { $ne: true },
      })
        .populate("categoryId", "name")
        .populate("sellerId", "name businessName")
        .sort({ createdAt: -1 })
        .limit(4)
        .lean(),
    ]);

    const ratingSummary = sellerStats[0] || { averageRating: 0, totalReviews: 0 };

    res.json({
      success: true,
      data: {
        ...listing,
        sellerStats: {
          averageRating: Number((ratingSummary.averageRating || 0).toFixed(1)),
          totalReviews: ratingSummary.totalReviews || 0,
        },
        sellerReviews,
        relatedListings: related,
      },
    });
  } catch (err) {
    next(err);
  }
}

// --- Seller Listing Management ---

export async function getMyListings(req, res, next) {
  try {
    const { status = "", search = "" } = req.query;
    const filter = {
      sellerId: req.user._id,
      isDeleted: { $ne: true },
    };

    if (status === "active") {
      filter.status = { $in: ["active", "approved"] };
    } else if (["pending", "rejected", "sold"].includes(status)) {
      filter.status = status;
    }

    if (search.trim()) {
      filter.title = new RegExp(search.trim(), "i");
    }

    const listings = await Listing.find(filter)
      .populate("categoryId", "name")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, data: listings });
  } catch (err) {
    next(err);
  }
}

export async function createListing(req, res, next) {
  try {
    const { title, description, price, categoryId, condition, location, images } =
      req.body;

    if (!mongoose.Types.ObjectId.isValid(categoryId)) {
      return res.status(400).json({ success: false, message: "Invalid category." });
    }

    const category = await Category.findOne({ _id: categoryId, isActive: true });
    if (!category) {
      return res
        .status(400)
        .json({ success: false, message: "Selected category is not available." });
    }

    const listing = await Listing.create({
      title,
      description,
      price,
      categoryId,
      condition,
      location,
      images,
      sellerId: req.user._id,
      status: "pending", // Always requires admin approval first
      isFeatured: false,
      views: 0,
    });

    res.status(201).json({
      success: true,
      message: "Listing created and submitted for admin approval.",
      data: listing,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateListing(req, res, next) {
  try {
    const { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing || listing.isDeleted) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    if (
      req.user.role !== "admin" &&
      listing.sellerId.toString() !== req.user.id
    ) {
      return res.status(403).json({
        success: false,
        message: "You can only edit your own listings.",
      });
    }

    // Handle listings with existing confirmed/paid orders carefully
    const activeOrder = await Order.findOne({
      listingId: listing._id,
      status: { $in: ["confirmed", "shipped", "delivered"] },
    }).lean();

    if (activeOrder) {
      return res.status(400).json({
        success: false,
        message:
          "This listing already has a confirmed or completed order and cannot be edited.",
      });
    }

    if (req.body.categoryId) {
      const cat = await Category.findById(req.body.categoryId);
      if (!cat) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid category selected." });
      }
    }

    const updatableFields = [
      "title",
      "description",
      "price",
      "categoryId",
      "condition",
      "location",
      "images",
    ];
    for (const field of updatableFields) {
      if (req.body[field] !== undefined) {
        listing[field] = req.body[field];
      }
    }

    // If a rejected listing is edited by seller, send back to pending for re-review
    if (listing.status === "rejected" && req.user.role !== "admin") {
      listing.status = "pending";
      listing.rejectionReason = "";
    }

    await listing.save();

    res.json({
      success: true,
      message: "Listing updated successfully.",
      data: listing,
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteListing(req, res, next) {
  try {
    const { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing || listing.isDeleted) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    if (
      req.user.role !== "admin" &&
      listing.sellerId.toString() !== req.user.id
    ) {
      return res.status(403).json({
        success: false,
        message: "You can only delete your own listings.",
      });
    }

    const activeOrder = await Order.findOne({
      listingId: listing._id,
      status: { $in: ["confirmed", "shipped"] },
    }).lean();

    if (activeOrder && req.user.role !== "admin") {
      return res.status(400).json({
        success: false,
        message:
          "Cannot delete a listing with an active in-progress shipment.",
      });
    }

    const orderCount = await Order.countDocuments({ listingId: listing._id });

    // Preserve historical records if any order ever referenced this listing
    if (orderCount > 0) {
      listing.isDeleted = true;
      listing.isFeatured = false;
      await listing.save();
    } else {
      await Listing.findByIdAndDelete(listing._id);
    }

    res.json({
      success: true,
      message: "Listing deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
}

// --- Admin Listing Management ---

export async function adminListAllListings(req, res, next) {
  try {
    const { search = "", status = "", category = "", sort = "newest" } = req.query;
    const filter = { isDeleted: { $ne: true } };

    if (search.trim()) {
      const rx = new RegExp(search.trim(), "i");
      filter.$or = [{ title: rx }, { location: rx }];
    }
    if (status === "active") {
      filter.status = { $in: ["active", "approved"] };
    } else if (["pending", "rejected", "sold"].includes(status)) {
      filter.status = status;
    }
    if (category.trim() && mongoose.Types.ObjectId.isValid(category.trim())) {
      filter.categoryId = category.trim();
    }

    let sortObj = { createdAt: -1 };
    if (sort === "price_asc") sortObj = { price: 1 };
    else if (sort === "price_desc") sortObj = { price: -1 };
    else if (sort === "popular") sortObj = { views: -1 };

    const listings = await Listing.find(filter)
      .populate("categoryId", "name")
      .populate("sellerId", "name email businessName")
      .sort(sortObj)
      .lean();

    res.json({ success: true, data: listings });
  } catch (err) {
    next(err);
  }
}

export async function adminModerateListing(req, res, next) {
  try {
    const { id } = req.params;
    const { decision, rejectionReason } = req.body;

    const listing = await Listing.findById(id);
    if (!listing || listing.isDeleted) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    listing.status = decision === "approved" ? "active" : "rejected";
    listing.rejectionReason = decision === "rejected" ? rejectionReason : "";
    await listing.save();

    await createNotification({
      userId: listing.sellerId,
      title:
        decision === "approved"
          ? "Listing Approved & Live!"
          : "Listing Rejected",
      message:
        decision === "approved"
          ? `Your listing "${listing.title}" is now live on the Bechedaw.com marketplace.`
          : `Your listing "${listing.title}" was rejected. ${rejectionReason || "Please review our community guidelines."}`,
      type: decision === "approved" ? "listing_approved" : "listing_rejected",
      link:
        decision === "approved"
          ? `/listings/${listing._id}`
          : "/dashboard/seller/listings",
    });

    res.json({
      success: true,
      message: `Listing ${decision === "approved" ? "approved and published" : "rejected"}.`,
      data: listing,
    });
  } catch (err) {
    next(err);
  }
}

export async function adminToggleFeatureListing(req, res, next) {
  try {
    const { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing || listing.isDeleted) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    if (!["active", "approved"].includes(listing.status) && !listing.isFeatured) {
      return res.status(400).json({
        success: false,
        message: "Only active/approved listings can be featured.",
      });
    }

    listing.isFeatured = !listing.isFeatured;
    await listing.save();

    res.json({
      success: true,
      message: listing.isFeatured
        ? "Listing marked as Featured."
        : "Listing removed from Featured.",
      data: listing,
    });
  } catch (err) {
    next(err);
  }
}

export async function adminRemoveListing(req, res, next) {
  try {
    const { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing || listing.isDeleted) {
      return res.status(404).json({ success: false, message: "Listing not found." });
    }

    const orderCount = await Order.countDocuments({ listingId: listing._id });
    if (orderCount > 0) {
      listing.isDeleted = true;
      listing.isFeatured = false;
      await listing.save();
    } else {
      await Listing.findByIdAndDelete(listing._id);
    }

    await createNotification({
      userId: listing.sellerId,
      title: "Listing Removed by Admin",
      message: `Your listing "${listing.title}" was removed by a moderator for violating platform policies.`,
      type: "listing_rejected",
      link: "/dashboard/seller/listings",
    });

    res.json({ success: true, message: "Listing removed successfully." });
  } catch (err) {
    next(err);
  }
}
