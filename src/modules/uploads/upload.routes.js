import { Router } from "express";
import multer from "multer";
import { verifyJWT } from "../../middlewares/auth.middleware.js";
import {
  uploadSingleImage,
  uploadMultipleImages,
} from "./upload.controller.js";

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB per image
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files (JPG, PNG, WebP) are allowed."));
    }
  },
});

const router = Router();

// Public upload allowed for registration avatar (small single image) or authenticated
router.post("/avatar", upload.single("image"), uploadSingleImage);
router.post("/image", verifyJWT, upload.single("image"), uploadSingleImage);
router.post(
  "/images",
  verifyJWT,
  upload.array("images", 6),
  uploadMultipleImages
);

export default router;
