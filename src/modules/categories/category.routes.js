import { Router } from "express";
import { verifyJWT, requireRole } from "../../middlewares/auth.middleware.js";
import { validateBody } from "../../middlewares/validate.middleware.js";
import {
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
  categorySchema,
  updateCategorySchema,
} from "./category.controller.js";

const router = Router();

router.get("/", listCategories);
router.get("/:id", getCategoryById);

router.post(
  "/",
  verifyJWT,
  requireRole("admin"),
  validateBody(categorySchema),
  createCategory
);
router.patch(
  "/:id",
  verifyJWT,
  requireRole("admin"),
  validateBody(updateCategorySchema),
  updateCategory
);
router.delete("/:id", verifyJWT, requireRole("admin"), deleteCategory);

export default router;
