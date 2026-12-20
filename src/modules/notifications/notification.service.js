import { Notification } from "./notification.model.js";

export async function createNotification({
  userId,
  title,
  message,
  type = "system",
  link = "",
}) {
  try {
    if (!userId) return null;
    return await Notification.create({
      userId,
      title,
      message,
      type,
      link,
    });
  } catch (err) {
    console.error("Failed to create notification:", err.message);
    return null;
  }
}
