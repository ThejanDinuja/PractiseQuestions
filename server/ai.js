import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const geminiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() })
  : null;

const groqClient = process.env.GROQ_API_KEY
  ? new OpenAI({
      apiKey: process.env.GROQ_API_KEY.trim(),
      baseURL: (
        process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1"
      ).trim(),
    })
  : null;

function extractJSON(text) {
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Model output did not contain valid JSON");
  }
}

/**
 * Converts \[ \] and \( \) LaTeX delimiters into $$ $$ and $ $,
 * since models inconsistently mix delimiter styles even when told not to.
 * This runs on every AI-generated field before it's saved or returned.
 */
function normalizeLatexDelimiters(str) {
  if (typeof str !== "string") return str;
  return str
    .replace(/\\\[/g, "$$")
    .replace(/\\\]/g, "$$")
    .replace(/\\\(/g, "$")
    .replace(/\\\)/g, "$");
}

function sanitizeFields(obj) {
  if (!obj || typeof obj !== "object") return obj;
  const clone = { ...obj };

  for (const key of ["question", "correct_answer", "model_solution"]) {
    if (clone[key]) clone[key] = normalizeLatexDelimiters(clone[key]);
  }

  if (Array.isArray(clone.mark_scheme)) {
    clone.mark_scheme = clone.mark_scheme.map((m) => ({
      ...m,
      criterion: normalizeLatexDelimiters(m.criterion),
    }));
  }

  // Fields used by /api/check-answer and /api/check-working
  if (clone.feedback) clone.feedback = normalizeLatexDelimiters(clone.feedback);
  if (clone.examiner_summary) {
    clone.examiner_summary = normalizeLatexDelimiters(clone.examiner_summary);
  }
  if (clone.explanation) {
    clone.explanation = normalizeLatexDelimiters(clone.explanation);
  }
  if (clone.common_pitfall) {
    clone.common_pitfall = normalizeLatexDelimiters(clone.common_pitfall);
  }
  if (Array.isArray(clone.step_marks)) {
    clone.step_marks = clone.step_marks.map((s) => ({
      ...s,
      step: normalizeLatexDelimiters(s.step),
      criterion: normalizeLatexDelimiters(s.criterion),
    }));
  }
  if (Array.isArray(clone.mark_breakdown)) {
    clone.mark_breakdown = clone.mark_breakdown.map((m) => ({
      ...m,
      criterion: normalizeLatexDelimiters(m.criterion),
      comment: normalizeLatexDelimiters(m.comment),
    }));
  }

  return clone;
}

async function withTimeout(runFn, timeoutMs = 20000, label = "AI request") {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error(`${label} timed out after ${timeoutMs}ms`)),
    timeoutMs
  );
  try {
    return await runFn(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls Gemini API first, falling back to Groq if Gemini fails, times out, or is unconfigured.
 */
export async function generateStructuredJSON({
  systemPrompt,
  userPrompt,
  temperature = 0.7,
}) {
  let lastError = null;

  // 1. Try Gemini API first
  if (geminiClient) {
    try {
      const response = await withTimeout(
        (signal) =>
          geminiClient.models.generateContent({
            model: (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim(),
            contents: userPrompt,
            config: {
              systemInstruction: systemPrompt,
              temperature,
              responseMimeType: "application/json",
              abortSignal: signal,
            },
          }),
        20000,
        "Gemini API"
      );
      const parsed = sanitizeFields(extractJSON(response.text || ""));
      return { data: parsed, provider: "gemini" };
    } catch (err) {
      console.warn("Gemini API failed, falling back to Groq:", err.message);
      lastError = err;
    }
  }

  // 2. Fallback to Groq API
  if (groqClient) {
    try {
      const completion = await withTimeout(
        (signal) =>
          groqClient.chat.completions.create(
            {
              model: (
                process.env.GROQ_MODEL || "openai/gpt-oss-120b"
              ).trim(),
              temperature,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt },
              ],
            },
            { signal }
          ),
        20000,
        "Groq API"
      );
      const raw = completion.choices[0]?.message?.content || "";
      const parsed = sanitizeFields(extractJSON(raw));
      return { data: parsed, provider: "groq" };
    } catch (err) {
      console.error("Groq API fallback also failed:", err.message);
      lastError = err;
    }
  }

  throw lastError || new Error("No AI provider configured in server/.env");
}