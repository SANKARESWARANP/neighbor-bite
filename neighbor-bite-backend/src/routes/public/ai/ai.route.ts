import { Router } from "express";
import {
  getAiQuota,
  getConversationById,
  getConversations,
  getRecommendations,
  postChatMessage,
  postFoodHelper,
  removeConversation,
} from "../../../controllers/public/ai/ai.controller";
import { AuthRequest } from "../../../middleware/auth_middleware";

const aiRoutes = Router();

aiRoutes.use(AuthRequest);

aiRoutes.get("/usage", getAiQuota);
aiRoutes.get("/conversations", getConversations);
aiRoutes.get("/conversations/:id", getConversationById);
aiRoutes.delete("/conversations/:id", removeConversation);
aiRoutes.post("/chat", postChatMessage);
aiRoutes.post("/food-helper", postFoodHelper);
aiRoutes.get("/recommendations", getRecommendations);

export default aiRoutes;
