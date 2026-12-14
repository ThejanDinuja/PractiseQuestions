import { GoogleGenAI } from "@google/genai";
import { generateStructuredJSON } from "./ai.js";

const vettingApiKey = (process.env.VETTING_GEMINI_API_KEY || "").trim();
const vettingClient = vettingApiKey
  ? new GoogleGenAI({ apiKey: vettingApiKey })
  : null;

const vettingModel = (
  process.env.VETTING_GEMINI_MODEL || "gemini-2.5-flash"
).trim();

function extractJsonObject(rawText = "") {
  const cleaned = String(rawText)
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Vetting model returned invalid JSON");
  }
}

/**
 * Vets a batch of generated questions in ONE call using VETTING_GEMINI_API_KEY.
 * Returns { verdicts: [{ question_number, valid, mistake }], skipped: boolean }
 */
export async function vetQuestionsBatch({ questions, subject, difficulty }) {
  if (!vettingClient || !Array.isArray(questions) || questions.length === 0) {
    return {
      skipped: true,
      verdicts: (questions || []).map((q, idx) => ({
        question_number: q.questionNumber || idx + 1,
        valid: true,
        mistake: "",
      })),
    };
  }

  const systemPrompt = `You are a strict Cambridge IGCSE ${subject.name} (${subject.code}) Quality & Validity Auditor.
Check EACH question, its marks, its stated answer, and its working/solution for real mathematical, physical, chemical, or logical flaws:
- Impossible or contradictory numbers (e.g., negative volume, negative length/mass/time where impossible, probability > 1 or < 0, division by zero, unsolvable or self-contradictory constraints).
- Wrong answer, wrong units, or solution that contradicts the question prompt.
- Ambiguous wording where two standard interpretations give different answers.

Do NOT nitpick minor style if the math/science and answer are valid. Only mark valid: false when there is a genuine error or flaw.
Return ONLY valid JSON:
{
  "verdicts": [
    {
      "question_number": 1,
      "valid": true,
      "mistake": ""
    }
  ]
}`;

  const payload = questions.map((q, idx) => ({
    question_number: q.questionNumber || idx + 1,
    difficulty: q.difficulty || difficulty || "mixed",
    marks: q.marks,
    question: q.question,
    correct_answer: q.correct_answer,
    model_solution: q.model_solution,
    mark_scheme: q.mark_scheme,
  }));

  const response = await vettingClient.models.generateContent({
    model: vettingModel,
    contents: JSON.stringify({ questions: payload }),
    config: {
      systemInstruction: systemPrompt,
      temperature: 0,
      responseMimeType: "application/json",
    },
  });

  const parsed = extractJsonObject(response.text || "{}");
  const verdictMap = new Map(
    (Array.isArray(parsed.verdicts) ? parsed.verdicts : []).map((v) => [
      Number(v.question_number),
      v,
    ])
  );

  const verdicts = questions.map((q, idx) => {
    const qNum = q.questionNumber || idx + 1;
    const found = verdictMap.get(qNum);
    if (!found) {
      return { question_number: qNum, valid: true, mistake: "" };
    }
    return {
      question_number: qNum,
      valid: Boolean(found.valid),
      mistake: String(found.mistake || "").trim(),
    };
  });

  return { skipped: false, verdicts };
}

/**
 * Regenerates/fixes ONLY ONE question using the primary AI chain,
 * explicitly passing the identified mistake so it is corrected.
 */
export async function repairSingleQuestion({
  originalQuestion,
  mistake,
  subject,
  topic,
  difficulty,
  attempt = 1,
}) {
  const systemPrompt = `You are a Senior Cambridge IGCSE ${subject.name} (${subject.code}) Question Author.
A previous draft of ONE question had a flaw. Fix ONLY this single question so that all numbers, physical/chemical quantities, working, final answer, and mark scheme are 100% consistent and solvable.
- Use $...$ for inline math/formulas/units and $$...$$ for display math. NEVER use \\[, \\], \\(, or \\).
- Return ONLY valid JSON matching:
{
  "topic_label": "Subtopic name",
  "question": "Corrected question prompt",
  "marks": 3,
  "correct_answer": "Exact final answer",
  "model_solution": "Step-by-step solution matching the question",
  "mark_scheme": [
    { "code": "M1", "criterion": "Method criterion" },
    { "code": "A1", "criterion": "Accuracy criterion" }
  ]
}`;

  const userPrompt = JSON.stringify({
    attempt,
    subject: `${subject.name} (${subject.code})`,
    topic: topic?.name || "Mixed Questions",
    difficulty: difficulty || "mixed",
    previous_question: originalQuestion,
    identified_mistake: mistake || "Question or answer had a mathematical/logical discrepancy.",
  });

  const { data } = await generateStructuredJSON({
    systemPrompt,
    userPrompt,
    temperature: 0.4,
  });

  return data;
}

/**
 * Rechecks one or more questions in a SINGLE batched AI call,
 * returning isolated per-question comparison & repair suggestions.
 */
export async function recheckQuestionsBatch({ items, subject }) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const systemPrompt = `You are a Senior Cambridge IGCSE ${subject.name} (${subject.code}) Examiner & Moderator performing an independent recheck.
For EACH item in "items", independently solve the question from scratch and compare against "current_verified_answer" and "current_verified_solution".
- Determine "matches_current": true if the current answer and solution are mathematically/scientifically sound and match your independent solve; false if there is any discrepancy, wrong value, or flawed question premise.
- If "matches_current" is false, explain "discrepancy_reason" clearly and provide "rechecked_answer", "rechecked_solution", and an updated "mark_breakdown".
- Use $...$ for inline math/formulas/units and $$...$$ for display math. NEVER use \\[, \\], \\(, or \\).

Return ONLY valid JSON:
{
  "results": [
    {
      "question_id": 123,
      "question_number": 1,
      "matches_current": true,
      "discrepancy_reason": "",
      "rechecked_answer": "...",
      "rechecked_solution": "...",
      "examiner_note": "..."
    }
  ]
}`;

  const payload = items.map((it) => ({
    question_id: it.questionId,
    question_number: it.questionNumber,
    marks: it.totalMarks,
    question: it.question,
    current_verified_answer: it.verifiedAnswer,
    current_verified_solution: it.verifiedSolution,
    student_answer: it.studentAnswer || "",
  }));

  const { data } = await generateStructuredJSON({
    systemPrompt,
    userPrompt: JSON.stringify({ items: payload }),
    temperature: 0,
  });

  const resultMap = new Map(
    (Array.isArray(data?.results) ? data.results : []).map((r) => [
      Number(r.question_id),
      r,
    ])
  );

  return items.map((it) => {
    const r = resultMap.get(Number(it.questionId)) || {};
    const matchesCurrent =
      typeof r.matches_current === "boolean" ? r.matches_current : true;
    return {
      questionId: it.questionId,
      questionNumber: it.questionNumber,
      matchesCurrent,
      discrepancyReason: String(r.discrepancy_reason || "").trim(),
      recheckedAnswer: r.rechecked_answer || it.verifiedAnswer,
      recheckedSolution: r.rechecked_solution || it.verifiedSolution,
      examinerNote:
        r.examiner_note ||
        (matchesCurrent
          ? "Recheck confirmed the current answer matches."
          : "Recheck found a discrepancy with the current answer."),
    };
  });
}
