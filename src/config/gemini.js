import { GoogleGenAI } from "@google/genai";
import { env } from "./env.js";

let aiClient = null;

export function getGeminiClient() {
  if (!env.geminiApiKey || env.geminiApiKey.includes("replace_with")) {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
  }
  return aiClient;
}
