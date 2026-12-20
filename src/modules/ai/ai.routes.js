import { Router } from "express";
import { validateBody } from "../../middlewares/validate.middleware.js";
import { chatWithAssistant, aiChatSchema } from "./ai.controller.js";

const router = Router();

router.post("/chat", validateBody(aiChatSchema), chatWithAssistant);

export default router;
