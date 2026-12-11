import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const ilmuClient = process.env.ILMU_API_KEY
  ? new OpenAI({
      apiKey: process.env.ILMU_API_KEY,
      baseURL: process.env.ILMU_BASE_URL || "https://api.ytlailabs.tech/v1",
    })
  : null;

const geminiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

function extractJSON(text) {
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

/**
 * Calls ILMU first, falling back to Gemini 4 Hydrogen if ILMU fails or is unconfigured.
 */
export async function generateStructuredJSON({
  systemPrompt,
  userPrompt,
  temperature = 0.7,
}) {
  let lastError = null;

  // 1. Try ILMU API first
  if (ilmuClient) {
    try {
      const completion = await ilmuClient.chat.completions.create({
        model: process.env.ILMU_MODEL || "ilmu-glm-5.3",
        temperature,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });
      const raw = completion.choices[0]?.message?.content || "";
      return { data: extractJSON(raw), provider: "ilmu" };
    } catch (err) {
      console.warn("ILMU API failed, falling back to Gemini:", err.message);
      lastError = err;
    }
  }

  // 2. Fallback to Gemini 4 Hydrogen
  if (geminiClient) {
    try {
      const response = await geminiClient.models.generateContent({
        model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          thinkingConfig: {
            thinkingLevel: "high",
          },
        },
      });
      return { data: extractJSON(response.text || ""), provider: "gemini" };
    } catch (err) {
      console.error("Gemini API fallback also failed:", err.message);
      lastError = err;
    }
  }

  throw lastError || new Error("No AI provider configured in server/.env");
}
