import { z } from "zod";
import { SellerApplication } from "./sellerApplication.model.js";
import { User } from "../users/user.model.js";
import { createNotification } from "../notifications/notification.service.js";

export const createSellerApplicationSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(120),
  businessDescription: z
    .string()
    .trim()
    .min(10, "Please describe your business (at least 10 characters)")
    .max(1000),
  nidOrDocument: z
    .string()
    .trim()
    .min(4, "Please upload or provide a valid NID/verification document"),
});

export const reviewApplicationSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  rejectionReason: z.string().trim().max(500).optional().default(""),
});

export async function getMySellerApplication(req, res, next) {
  try {
    const application = await SellerApplication.findOne({
      userId: req.user._id,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: application,
      userRole: req.user.role,
      sellerStatus: req.user.sellerStatus,
    });
  } catch (err) {
    next(err);
  }
}

export async function submitSellerApplication(req, res, next) {
  try {
    if (req.user.role === "admin") {
      return res
        .status(400)
        .json({ success: false, message: "Admins cannot apply as sellers." });
    }
    if (req.user.role === "seller" && req.user.sellerStatus === "approved") {
      return res.status(400).json({
        success: false,
        message: "You are already an approved seller.",
      });
    }

    const { businessName, businessDescription, nidOrDocument } = req.body;

    // If user already has a pending application (e.g. registered as seller), allow updating it with NID
    const existingPending = await SellerApplication.findOne({
      userId: req.user._id,
      status: "pending",
    });

    if (existingPending) {
      existingPending.businessName = businessName;
      existingPending.businessDescription = businessDescription;
      existingPending.nidOrDocument = nidOrDocument;
      await existingPending.save();

      await User.findByIdAndUpdate(req.user._id, {
        $set: { businessName, businessDescription },
      });

      return res.json({
        success: true,
        message: "Your pending seller application has been updated.",
        data: existingPending,
      });
    }

    const application = await SellerApplication.create({
      userId: req.user._id,
      businessName,
      businessDescription,
      nidOrDocument,
      status: "pending",
    });

    await User.findByIdAndUpdate(req.user._id, {
      $set: {
        businessName,
        businessDescription,
        ...(req.user.role === "seller" ? { sellerStatus: "pending" } : {}),
      },
    });

    res.status(201).json({
      success: true,
      message: "Seller application submitted! Waiting for admin approval.",
      data: application,
    });
  } catch (err) {
    next(err);
  }
}

export async function adminListApplications(req, res, next) {
  try {
    const { status = "" } = req.query;
    const filter = {};
    if (["pending", "approved", "rejected"].includes(status)) {
      filter.status = status;
    }

    const applications = await SellerApplication.find(filter)
      .populate("userId", "name email profileImage image role sellerStatus isBanned")
      .populate("reviewedBy", "name email")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, data: applications });
  } catch (err) {
    next(err);
  }
}

export async function adminReviewApplication(req, res, next) {
  try {
    const { id } = req.params;
    const { decision, rejectionReason } = req.body;

    const app = await SellerApplication.findById(id);
    if (!app) {
      return res
        .status(404)
        .json({ success: false, message: "Seller application not found." });
    }

    app.status = decision;
    app.reviewedBy = req.user._id;
    app.reviewedAt = new Date();
    app.rejectionReason = decision === "rejected" ? rejectionReason : "";
    await app.save();

    const applicant = await User.findById(app.userId);
    if (applicant) {
      if (decision === "approved") {
        applicant.role = "seller";
        applicant.sellerStatus = "approved";
        applicant.businessName = app.businessName;
        applicant.businessDescription = app.businessDescription;
      } else {
        // If existing buyer applied, they stay as 'user'; if registered as seller, sellerStatus = 'rejected'
        if (applicant.role === "seller") {
          applicant.sellerStatus = "rejected";
        }
      }
      await applicant.save();

      await createNotification({
        userId: applicant._id,
        title:
          decision === "approved"
            ? "Seller Application Approved!"
            : "Seller Application Rejected",
        message:
          decision === "approved"
            ? `Your store "${app.businessName}" has been verified. You can now access the Seller Dashboard and create listings.`
            : rejectionReason ||
              "Unfortunately your seller application was not approved. You may update your details and reapply.",
        type: decision === "approved" ? "seller_approved" : "seller_rejected",
        link:
          decision === "approved"
            ? "/dashboard/seller"
            : "/dashboard/user/become-seller",
      });
    }

    res.json({
      success: true,
      message: `Application ${decision} successfully.`,
      data: app,
    });
  } catch (err) {
    next(err);
  }
}
