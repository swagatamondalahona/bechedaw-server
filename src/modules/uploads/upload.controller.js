import { cloudinary, isCloudinaryConfigured } from "../../config/cloudinary.js";

function uploadBufferToCloudinary(buffer, folder = "bechedaw") {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        transformation: [{ quality: "auto", fetch_format: "auto" }],
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
}

export async function uploadSingleImage(req, res, next) {
  try {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          "Cloudinary is not configured yet on the server. You can still paste an image URL or configure Cloudinary keys in server/.env.",
      });
    }

    if (!req.file) {
      return res
        .status(400)
        .json({ success: false, message: "No image file provided." });
    }

    const folder = `bechedaw/${req.body.folder || "general"}`;
    const result = await uploadBufferToCloudinary(req.file.buffer, folder);

    res.status(201).json({
      success: true,
      data: {
        url: result.secure_url,
        publicId: result.public_id,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function uploadMultipleImages(req, res, next) {
  try {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          "Cloudinary is not configured yet on the server. Please configure Cloudinary keys or paste image URLs.",
      });
    }

    if (!req.files || req.files.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "No image files provided." });
    }

    const folder = `bechedaw/${req.body.folder || "listings"}`;
    const results = await Promise.all(
      req.files.map((file) => uploadBufferToCloudinary(file.buffer, folder))
    );

    res.status(201).json({
      success: true,
      data: results.map((r) => ({
        url: r.secure_url,
        publicId: r.public_id,
      })),
    });
  } catch (err) {
    next(err);
  }
}
