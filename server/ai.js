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

// Track models that hit daily/minute 429 quota so we skip them temporarily
const rateLimitedUntil = new Map();

function sanitizeModelJsonString(raw = "") {
  let text = String(raw).trim();

  // Strip ```json fences if present
  text = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  // Extract outermost JSON object if extra prose surrounds it
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1);
  }

  // Walk character-by-character inside JSON strings so valid escapes stay intact
  // and any broken LaTeX backslash (\underline, \frac, \times, \rightarrow, \sqrt, etc.)
  // gets properly escaped to \\ instead of crashing JSON.parse.
  let out = "";
  let inString = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }

    if (ch === '"') {
      inString = false;
      out += ch;
      continue;
    }

    if (ch === "\\") {
      const next = text[i + 1];
      if (next === undefined) {
        out += "\\\\";
        continue;
      }

      // Already an escaped backslash -> preserve pair
      if (next === "\\") {
        out += "\\\\";
        i++;
        continue;
      }

      // Escaped quote or forward slash -> valid JSON
      if (next === '"' || next === "/") {
        out += "\\" + next;
        i++;
        continue;
      }

      // Unicode escape: valid ONLY if followed by 4 hex digits (otherwise e.g. \underline)
      if (next === "u") {
        const hex = text.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += "\\u" + hex;
          i += 5;
        } else {
          out += "\\\\u";
          i++;
        }
        continue;
      }

      // Control escapes \b, \f, \n, \r, \t:
      // If followed by another letter (e.g. \frac, \times, \text, \rightarrow, \beta, \neq, \nu),
      // it's a LaTeX macro, NOT a control character -> double-escape it.
      if (next === "b" || next === "f" || next === "n" || next === "r" || next === "t") {
        const afterNext = text[i + 2] || "";
        if (/[a-zA-Z]/.test(afterNext)) {
          out += "\\\\" + next;
        } else {
          out += "\\" + next;
        }
        i++;
        continue;
      }

      // Any other \X (e.g. \sqrt, \left, \right, \pi, \theta, \alpha, \frac, \div, \pm, \(, \[)
      out += "\\\\" + next;
      i++;
      continue;
    }

    // Raw unescaped control chars inside strings
    if (ch === "\n") {
      out += "\\n";
    } else if (ch === "\r") {
      out += "\\r";
    } else if (ch === "\t") {
      out += "\\t";
    } else {
      out += ch;
    }
  }

  return out;
}

function extractJSON(text) {
  const cleaned = sanitizeModelJsonString(text);
  return JSON.parse(cleaned);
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
  if (Array.isArray(clone.questions)) {
    clone.questions = clone.questions.map((q) => sanitizeFields(q));
  }
  if (Array.isArray(clone.results)) {
    clone.results = clone.results.map((r) => sanitizeFields(r));
  }

  return clone;
}

async function withTimeout(runFn, timeoutMs = 25000, label = "AI request") {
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
  // Reasoning models like gemini-4-hydrogen need more time than flash-lite
  const isHydrogen = model.toLowerCase().includes("hydrogen");
  const timeoutMs = isHydrogen ? 45000 : 25000;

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
    timeoutMs,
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
    25000,
    label
  );
  const raw = completion.choices[0]?.message?.content || "";
  return sanitizeFields(extractJSON(raw));
}

function getGeminiModelChain() {
  const skipped = new Set(
    (process.env.GEMINI_SKIP_MODELS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const extraModels = (process.env.GEMINI_OTHER_MODELS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const candidates = [
    (process.env.GEMINI_HYDROGEN_MODEL || "gemini-4-hydrogen").trim(),
    (process.env.GEMINI_LITE_MODEL || "gemini-3.5-flash-lite").trim(),
    (process.env.GEMINI_MODEL || "gemini-3.8-flash").trim(),
    ...extraModels,
  ].filter(Boolean);

  const now = Date.now();
  const unique = [];
  for (const m of candidates) {
    if (skipped.has(m)) continue;
    const blockedUntil = rateLimitedUntil.get(m) || 0;
    if (blockedUntil > now) continue;
    if (!unique.includes(m)) {
      unique.push(m);
    }
  }
  return unique;
}

/**
 * Fallback chain:
 * 1. Gemini Hydrogen (GEMINI_HYDROGEN_MODEL)
 * 2. Other Gemini models (GEMINI_LITE_MODEL, GEMINI_MODEL, GEMINI_OTHER_MODELS)
 * 3. Groq (GROQ_MODEL)
 */
export async function generateStructuredJSON({
  systemPrompt,
  userPrompt,
  temperature = 0.7,
  allowFallback = true,
}) {
  let lastError = null;
  const geminiModels = getGeminiModelChain();

  if (geminiClient) {
    for (let i = 0; i < geminiModels.length; i++) {
      const modelName = geminiModels[i];
      if (i > 0 && !allowFallback) break;

      try {
        const data = await callGeminiModel({
          model: modelName,
          systemPrompt,
          userPrompt,
          temperature,
        });
        return { data, provider: `gemini:${modelName}` };
      } catch (err) {
        const msg = String(err?.message || err);
        console.warn(`Gemini (${modelName}) failed:`, msg);
        if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
          // Skip rate-limited model for 10 minutes
          rateLimitedUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        }
        lastError = err;
      }
    }
  }

  if (!allowFallback) {
    throw lastError || new Error("Primary AI call failed");
  }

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
      console.error("Groq API fallback failed:", err.message);
      lastError = err;
    }
  }

  throw lastError || new Error("No AI provider configured in server/.env");
}
