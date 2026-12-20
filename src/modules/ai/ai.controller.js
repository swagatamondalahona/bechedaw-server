import { z } from "zod";
import { getGeminiClient } from "../../config/gemini.js";
import { env } from "../../config/env.js";
import { Listing } from "../listings/listing.model.js";
import { Category } from "../categories/category.model.js";

export const aiChatSchema = z.object({
  message: z.string().trim().min(1, "Please enter a message").max(800),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1500),
      })
    )
    .max(10)
    .optional()
    .default([]),
});

// Extract optional numeric budget or location hints to prioritize relevant live listings
function extractHints(text) {
  const lower = text.toLowerCase();
  const budgetMatch = lower.match(
    /(?:under|below|max|within|less than|<=?)\s*(?:bdt|tk|৳)?\s*([\d,]+)/i
  );
  const maxPrice = budgetMatch
    ? Number(budgetMatch[1].replace(/,/g, ""))
    : null;

  const conditionMatch = lower.match(/\b(like-new|refurbished|used|new)\b/i);
  const condition = conditionMatch ? conditionMatch[1].toLowerCase() : null;

  return { maxPrice, condition };
}

export async function chatWithAssistant(req, res, next) {
  try {
    const { message, history } = req.body;
    const ai = getGeminiClient();

    if (!ai) {
      return res.status(503).json({
        success: false,
        message:
          "Bechedaw Assistant is currently offline because GEMINI_API_KEY is not configured on the server.",
      });
    }

    // Fetch ONLY safe public data from MongoDB
    const { maxPrice, condition } = extractHints(message);

    const baseFilter = {
      status: { $in: ["active", "approved"] },
      isDeleted: { $ne: true },
    };

    const prioritizedFilter = { ...baseFilter };
    if (maxPrice && !Number.isNaN(maxPrice) && maxPrice > 0) {
      prioritizedFilter.price = { $lte: maxPrice };
    }
    if (condition) {
      prioritizedFilter.condition = condition;
    }

    const [categories, prioritizedListings, fallbackListings] = await Promise.all([
      Category.find({ isActive: true }).select("name description").lean(),
      Listing.find(prioritizedFilter)
        .populate("categoryId", "name")
        .select("title description price condition location images views isFeatured")
        .sort({ isFeatured: -1, views: -1, createdAt: -1 })
        .limit(25)
        .lean(),
      Listing.find(baseFilter)
        .populate("categoryId", "name")
        .select("title description price condition location images views isFeatured")
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
    ]);

    // Merge unique listings up to 30 items for grounded context
    const listingMap = new Map();
    for (const item of [...prioritizedListings, ...fallbackListings]) {
      const id = item._id.toString();
      if (!listingMap.has(id) && listingMap.size < 30) {
        listingMap.set(id, item);
      }
    }
    const safeListings = Array.from(listingMap.values());

    const catalogContext = safeListings.map((l) => ({
      id: l._id.toString(),
      title: l.title,
      priceBDT: l.price,
      condition: l.condition,
      location: l.location,
      category: l.categoryId?.name || "General",
      summary: (l.description || "").slice(0, 140),
    }));

    const categoryContext = categories.map((c) => c.name);

    const systemInstruction = `You are "Bechedaw Assistant", the official AI shopping assistant for Bechedaw.com — a verified community marketplace for pre-owned goods in Bangladesh.

STRICT RULES:
1. NEVER invent, fabricate, or hallucinate listings, prices, locations, sellers, or availability.
2. ONLY recommend listings from the LIVE_LISTINGS JSON provided below. If nothing matches the user's exact request (e.g., budget, city, or product), state honestly that no exact match is currently listed and suggest the closest real alternatives or relevant categories from AVAILABLE_CATEGORIES.
3. Help users understand listing conditions:
   - "new": Brand-new, unused item.
   - "like-new": Gently used with virtually no signs of wear.
   - "used": Pre-owned with normal wear, fully functional.
   - "refurbished": Professionally inspected, repaired, or restored.
4. Answer platform FAQs accurately:
   - Buying: Browse listings -> click Buy Now -> confirm shipping address -> pay securely via Stripe -> seller ships -> buyer marks delivered -> leave 1 verified review.
   - Selling: Register as Seller or apply via "Become a Seller" with business details & NID -> Admin verifies & approves -> create listings (moderated by Admin before going live).
   - Safety: Verified sellers, moderated listings, server-verified Stripe payments, and buyer reviews.
5. Keep replies friendly, concise, and helpful. Currency is BDT.
6. ALWAYS respond in valid JSON with this exact shape:
{
  "reply": "Your concise helpful response in plain text or light markdown",
  "recommendedListingIds": ["id1", "id2"]
}
Only include IDs in "recommendedListingIds" that exist verbatim in LIVE_LISTINGS (max 4 IDs). If no listings are relevant to recommend, return an empty array [].

AVAILABLE_CATEGORIES: ${JSON.stringify(categoryContext)}
LIVE_LISTINGS: ${JSON.stringify(catalogContext)}`;

    const conversationText = history
      .slice(-6)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n");

    const prompt = conversationText
      ? `${conversationText}\nUser: ${message}`
      : `User: ${message}`;

    const response = await ai.models.generateContent({
      model: env.geminiModel,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        temperature: 0.3,
      },
    });

    const rawText = response.text || "";
    let parsedReply = rawText;
    let recommendedIds = [];

    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, "")
        .replace(/```$/i, "")
        .trim();
      const json = JSON.parse(cleaned);
      if (typeof json.reply === "string") parsedReply = json.reply;
      if (Array.isArray(json.recommendedListingIds)) {
        recommendedIds = json.recommendedListingIds.filter(
          (id) => typeof id === "string" && listingMap.has(id)
        );
      }
    } catch {
      // Fallback to raw text if model did not strictly format JSON
      parsedReply =
        rawText.trim() ||
        "I'm sorry, I couldn't process that request right now. Please try rephrasing.";
    }

    // Hydrate only verified DB listings
    const recommendedListings = recommendedIds.slice(0, 4).map((id) => {
      const l = listingMap.get(id);
      return {
        _id: l._id,
        title: l.title,
        price: l.price,
        condition: l.condition,
        location: l.location,
        category: l.categoryId?.name || "General",
        image: l.images?.[0] || "",
      };
    });

    res.json({
      success: true,
      data: {
        reply: parsedReply,
        recommendedListings,
      },
    });
  } catch (err) {
    console.error("[Bechedaw Assistant Error]", err?.message || err);
    return res.status(502).json({
      success: false,
      message:
        "Bechedaw Assistant encountered a temporary issue connecting to the AI service. Please try again in a moment.",
    });
  }
}
