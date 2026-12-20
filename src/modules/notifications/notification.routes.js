import { Router } from "express";
import { verifyJWT } from "../../middlewares/auth.middleware.js";
import { Notification } from "./notification.model.js";

const router = Router();

router.get("/", verifyJWT, async (req, res, next) => {
  try {
    const notifications = await Notification.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    const unreadCount = await Notification.countDocuments({
      userId: req.user._id,
      isRead: false,
    });
    res.json({ success: true, data: notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id/read", verifyJWT, async (req, res, next) => {
  try {
    await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { isRead: true } }
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.patch("/read-all", verifyJWT, async (req, res, next) => {
  try {
    await Notification.updateMany(
      { userId: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
