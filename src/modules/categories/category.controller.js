import mongoose from "mongoose";
import { z } from "zod";
import { Category } from "./category.model.js";
import { Listing } from "../listings/listing.model.js";

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required").max(80),
  description: z.string().trim().max(500).optional().default(""),
  image: z.string().trim().max(1000).optional().default(""),
  isActive: z.boolean().optional().default(true),
});

export const updateCategorySchema = categorySchema.partial();

export async function listCategories(req, res, next) {
  try {
    const includeInactive = req.query.includeInactive === "true";
    const match = includeInactive ? {} : { isActive: true };

    const categories = await Category.aggregate([
      { $match: match },
      {
        $lookup: {
          from: "listings",
          let: { cid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$categoryId", "$$cid"] },
                status: { $in: ["active", "approved"] },
                isDeleted: { $ne: true },
              },
            },
          ],
          as: "activeListings",
        },
      },
      {
        $lookup: {
          from: "listings",
          let: { cid: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$categoryId", "$$cid"] },
                isDeleted: { $ne: true },
              },
            },
          ],
          as: "allListings",
        },
      },
      {
        $project: {
          name: 1,
          description: 1,
          image: 1,
          isActive: 1,
          createdAt: 1,
          listingCount: { $size: "$activeListings" },
          totalListingCount: { $size: "$allListings" },
        },
      },
      { $sort: { listingCount: -1, name: 1 } },
    ]);

    res.json({ success: true, data: categories });
  } catch (err) {
    next(err);
  }
}

export async function getCategoryById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid category ID." });
    }

    const category = await Category.findById(id).lean();
    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found." });
    }

    const listingCount = await Listing.countDocuments({
      categoryId: id,
      status: { $in: ["active", "approved"] },
      isDeleted: { $ne: true },
    });

    res.json({ success: true, data: { ...category, listingCount } });
  } catch (err) {
    next(err);
  }
}

export async function createCategory(req, res, next) {
  try {
    const existing = await Category.findOne({
      name: new RegExp(`^${req.body.name}$`, "i"),
    });
    if (existing) {
      return res
        .status(409)
        .json({ success: false, message: "A category with this name already exists." });
    }

    const category = await Category.create(req.body);
    res.status(201).json({
      success: true,
      message: "Category created successfully.",
      data: category,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateCategory(req, res, next) {
  try {
    const { id } = req.params;
    const category = await Category.findByIdAndUpdate(
      id,
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found." });
    }
    res.json({
      success: true,
      message: "Category updated successfully.",
      data: category,
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteCategory(req, res, next) {
  try {
    const { id } = req.params;
    const attachedCount = await Listing.countDocuments({
      categoryId: id,
      isDeleted: { $ne: true },
    });

    if (attachedCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete this category because ${attachedCount} listing(s) are still attached to it.`,
      });
    }

    const deleted = await Category.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Category not found." });
    }

    res.json({
      success: true,
      message: "Category deleted successfully.",
    });
  } catch (err) {
    next(err);
  }
}
