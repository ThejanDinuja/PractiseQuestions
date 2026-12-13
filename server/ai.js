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

const thirdApiKey = (
  process.env.THIRD_AI_API_KEY ||
  process.env.ILMU_API_KEY ||
  ""
).trim();

const thirdBaseUrl = (
  process.env.THIRD_AI_BASE_URL ||
  process.env.ILMU_BASE_URL ||
  "https://api.ilmu.ai/v1"
).trim();

const thirdModel = (
  process.env.THIRD_AI_MODEL ||
  process.env.ILMU_MODEL ||
  ""
).trim();

const thirdClient =
  thirdApiKey && thirdBaseUrl
    ? new OpenAI({
        apiKey: thirdApiKey,
        baseURL: thirdBaseUrl,
      })
    : null;

// --- NEW: repair control characters / stray backslashes inside raw JSON text
// before we ever hand it to JSON.parse. LLMs frequently emit LaTeX like
// \rightarrow, \text{...}, \times, \beta etc. with a single backslash.
// JSON.parse treats \r, \n, \t, \f, \b as control-character escapes and will
// silently corrupt them (e.g. "\rightarrow" -> "<CR>ightarrow").
function sanitizeModelJsonString(raw = "") {
  let text = String(raw).trim();

  // Strip ```json fences if present
  text = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  // Fix single backslashes before letters that JSON treats as control escapes:
  // \b (backspace), \f (form feed), \n (newline), \r (carriage return), \t (tab)
  // Only when followed by 2+ letters, typical of LaTeX commands like \text,
  // \frac, \times, \rightarrow, \beta, \rho (as opposed to a genuine escaped
  // newline/tab inside prose, which is far less common in these fields but
  // this heuristic can still occasionally over-fire — see note below).
  text = text.replace(/\\(b|f|n|r|t)(?=[a-zA-Z]{2,})/g, "\\\\$1");

  // Escape any stray single backslash not starting a valid JSON escape
  // (\", \\, \/, \b, \f, \n, \r, \t, \uXXXX)
  text = text.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");

  return text;
}

function extractJSON(text) {
  const cleaned = sanitizeModelJsonString(text);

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

async function callGeminiModel({ model, systemPrompt, userPrompt, temperature }) {
  const response = await withTimeout(
    (signal) =>
      geminiClient.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          temperature,
          responseMimeType: "application/json",
          abortSignal: signal,
        },
      }),
    20000,
    `Gemini (${model})`
  );
  return sanitizeFields(extractJSON(response.text || ""));
}

async function callOpenAICompatible({
  client,
  model,
  label,
  systemPrompt,
  userPrompt,
  temperature,
}) {
  const completion = await withTimeout(
    (signal) =>
      client.chat.completions.create(
        {
          model,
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
    label
  );
  const raw = completion.choices[0]?.message?.content || "";
  return sanitizeFields(extractJSON(raw));
}

/**
 * Fallback chain:
 * 1. Gemini primary model (GEMINI_MODEL)
 * 2. Gemini 3.5 Flash-Lite (gemini-3.5-flash-lite)
 * 3. Groq (GROQ_MODEL)
 * 4. 3rd OpenAI-compatible provider (THIRD_AI_* or ILMU_*)
 */
export async function generateStructuredJSON({
  systemPrompt,
  userPrompt,
  temperature = 0.7,
  allowFallback = true,
}) {
  let lastError = null;
  const primaryGeminiModel = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
  const liteGeminiModel = (
    process.env.GEMINI_LITE_MODEL || "gemini-3.5-flash-lite"
  ).trim();

  // 1. Primary Gemini model
  if (geminiClient) {
    try {
      const data = await callGeminiModel({
        model: primaryGeminiModel,
        systemPrompt,
        userPrompt,
        temperature,
      });
      return { data, provider: `gemini:${primaryGeminiModel}` };
    } catch (err) {
      console.warn(`Gemini (${primaryGeminiModel}) failed:`, err.message);
      lastError = err;
    }

    // 2. Gemini 3.5 Flash-Lite
    if (allowFallback && liteGeminiModel && liteGeminiModel !== primaryGeminiModel) {
      try {
        const data = await callGeminiModel({
          model: liteGeminiModel,
          systemPrompt,
          userPrompt,
          temperature,
        });
        return { data, provider: `gemini:${liteGeminiModel}` };
      } catch (err) {
        console.warn(`Gemini (${liteGeminiModel}) failed:`, err.message);
        lastError = err;
      }
    }
  }

  if (!allowFallback) {
    throw lastError || new Error("Primary AI call failed");
  }

  // 3. Groq fallback
  if (groqClient) {
    try {
      const groqModel = (
        process.env.GROQ_MODEL || "openai/gpt-oss-120b"
      ).trim();
      const data = await callOpenAICompatible({
        client: groqClient,
        model: groqModel,
        label: `Groq (${groqModel})`,
        systemPrompt,
        userPrompt,
        temperature,
      });
      return { data, provider: "groq" };
    } catch (err) {
      console.warn("Groq API fallback failed:", err.message);
      lastError = err;
    }
  }

  // 4. 3rd provider fallback
  if (thirdClient && thirdModel) {
    try {
      const data = await callOpenAICompatible({
        client: thirdClient,
        model: thirdModel,
        label: `Third Provider (${thirdModel})`,
        systemPrompt,
        userPrompt,
        temperature,
      });
      return { data, provider: "third-provider" };
    } catch (err) {
      console.error("3rd AI provider fallback failed:", err.message);
      lastError = err;
    }
  }

  throw lastError || new Error("No AI provider configured in server/.env");
}