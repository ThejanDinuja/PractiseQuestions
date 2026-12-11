import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { SYLLABI } from "./syllabus.js";
import { generateStructuredJSON } from "./ai.js";
import {
  getAllStats,
  getRecentQuestions,
  saveGeneratedQuestion,
  getQuestionById,
  recordAttempt,
  resetSubjectStats,
} from "./db.js";

dotenv.config();

if (!process.env.ILMU_API_KEY && !process.env.GEMINI_API_KEY) {
  console.error("ERROR: Set ILMU_API_KEY and/or GEMINI_API_KEY in server/.env");
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// GET /api/stats - Retrieve per-subject score statistics
app.get("/api/stats", (_req, res) => {
  try {
    res.json({ stats: getAllStats() });
  } catch (err) {
    console.error("Stats error:", err);
    res.status(500).json({ error: "Failed to load statistics." });
  }
});

// POST /api/stats/reset - Reset score stats for a specific subject
app.post("/api/stats/reset", (req, res) => {
  const { subjectCode } = req.body;
  if (!SYLLABI[subjectCode]) {
    return res.status(400).json({ error: "Invalid subject code." });
  }
  try {
    const stats = resetSubjectStats(subjectCode);
    res.json({ stats });
  } catch (err) {
    console.error("Reset stats error:", err);
    res.status(500).json({ error: "Failed to reset statistics." });
  }
});

// POST /api/generate - Generate a fresh Cambridge IGCSE Extended question
app.post("/api/generate", async (req, res) => {
  const { subjectCode, topicId, difficulty = "medium" } = req.body;

  const subject = SYLLABI[subjectCode];
  if (!subject) {
    return res.status(400).json({ error: "Invalid subject selected." });
  }

  const topic = subject.topics.find((t) => t.id === topicId);
  if (!topic) {
    return res.status(400).json({ error: "Invalid topic selected." });
  }

  const previousQuestions = getRecentQuestions(subjectCode, topicId, 25);
  const avoidanceBlock =
    previousQuestions.length > 0
      ? `\nDO NOT repeat or closely paraphrase any of these previously generated questions:\n${previousQuestions
          .map((q, i) => `${i + 1}.${q.slice(0, 180)}...`)
          .join("\n")}`
      : "";

  const systemPrompt = `You are a Senior Principal Examiner for Cambridge Assessment International Education (CAIE) IGCSE ${subject.name} (${subject.code}), ${subject.tier}.

Your task is to write ONE authentic, high-quality Cambridge IGCSE **Extended tier** exam question on the requested syllabus topic.

STRICT EXAM STANDARDS:
1. Only generate Extended-tier level content (grades A* to E difficulty; include multi-step reasoning, Extended-only formulas/concepts, and rigorous numerical or structured problems).
2. Use official Cambridge command words accurately (e.g., Calculate, Determine, Show that, Explain, Deduce, State and explain, Solve, Simplify).
3. Allocate realistic marks between 2 and 6 marks depending on complexity and difficulty (${difficulty.toUpperCase()}).
4. Format all mathematical expressions, equations, chemical formulas, ions, and units using clean LaTeX wrapped in $...$ for inline math or $$...$$ for display math (e.g., $x^2 - 5x + 6 = 0$, $\\text{H}_2\\text{SO}_4$, $3.2 \\times 10^4\\text{ m/s}$). Escape backslashes properly inside JSON strings.
5. Do NOT require external diagrams that aren't described completely in text—all measurements, coordinates, or circuits must be fully specified in words and math.
6. Return ONLY valid JSON matching this exact schema (no extra commentary or markdown):
{
  "question": "Full exam question text with LaTeX formatting (do not include the mark bracket at the end, it is rendered separately)",
  "marks": 4,
  "correct_answer": "Concise final answer with units/form required (e.g., $x = 3.5\\text{ cm}$)",
  "model_solution": "Clear, step-by-step full solution showing every substitution and intermediate value in LaTeX",
  "mark_scheme": [
    {
      "code": "M1",
      "criterion": "Exact method or equation required to earn this mark"
    },
    {
      "code": "A1",
      "criterion": "Exact numerical accuracy or final statement required (cao / oe)"
    }
  ]
}
Ensure the number of items in "mark_scheme" equals "marks", using standard Cambridge mark codes: M1/M2 (Method), A1/A2 (Accuracy), B1/B2 (Independent mark).${avoidanceBlock}`;

  try {
    const { data: parsed, provider } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Generate a ${difficulty.toUpperCase()} difficulty Cambridge IGCSE ${subject.name} (${subject.code}) Extended question for the topic: "${topic.name}" (${topic.description}).`,
      temperature: 0.75,
    });

    const questionId = saveGeneratedQuestion({
      subjectCode,
      topicId,
      difficulty,
      question: parsed.question,
      marks: Number(parsed.marks),
      correct_answer: parsed.correct_answer,
      model_solution: parsed.model_solution,
      mark_scheme: parsed.mark_scheme,
    });

    res.json({
      id: questionId,
      subjectCode,
      topicId,
      difficulty,
      question: parsed.question,
      marks: Number(parsed.marks),
      provider,
    });
  } catch (err) {
    console.error("Generate error:", err);
    res.status(500).json({
      error: "Failed to generate a question. Check your API keys in server/.env and try again.",
    });
  }
});

// POST /api/check-answer - Check ONLY the final answer (does NOT reveal working)
app.post("/api/check-answer", async (req, res) => {
  const { questionId, studentAnswer } = req.body;

  if (!studentAnswer || !studentAnswer.trim()) {
    return res.status(400).json({ error: "Please enter a final answer first." });
  }

  const record = getQuestionById(questionId);
  if (!record) {
    return res.status(404).json({ error: "Question not found." });
  }

  const subject = SYLLABI[record.subject_code];

  const systemPrompt = `You are a Cambridge IGCSE ${subject.name} (${subject.code}) Extended examiner grading ONLY a student's final answer.

RULES:
1. Compare the student's final answer against the official correct answer and mark scheme.
2. Accept mathematically and scientifically equivalent forms unless the question specifically demanded a particular form (e.g., accept 0.5, 1/2, 50%; accept 2.50 or 2.5; accept equivalent algebraic forms; accept standard rounding to 3 significant figures for non-exact IGCSE answers; accept reasonable unit notation like m/s or m s^-1).
3. Do NOT reveal the step-by-step working or model solution—only evaluate the final answer and give a 1-sentence comment (e.g., noting missing units, rounding error, or confirming accuracy).
4. Use $...$ for any LaTeX math/units in your feedback.
5. Return ONLY valid JSON:
{
  "is_correct": true,
  "feedback": "Brief 1-2 sentence assessment of the final answer without giving away the working steps."
}`;

  try {
    const { data: parsed } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Question: ${record.question}
Official Correct Answer: ${record.correct_answer}
Mark Scheme: ${JSON.stringify(record.mark_scheme)}
Student's Final Answer: ${studentAnswer}`,
      temperature: 0,
    });

    const isCorrect = Boolean(parsed.is_correct);

    const stats = recordAttempt({
      questionId: record.id,
      subjectCode: record.subject_code,
      isCorrect,
      marksEarned: isCorrect ? record.marks : 0,
      marksPossible: record.marks,
    });

    res.json({
      is_correct: isCorrect,
      correct_answer: record.correct_answer,
      feedback: parsed.feedback,
      stats,
    });
  } catch (err) {
    console.error("Check answer error:", err);
    res.status(500).json({ error: "Failed to evaluate answer. Please try again." });
  }
});

// POST /api/explain-concept - Deeper concept explanation for a wrong final answer (no full solution spoiler)
app.post("/api/explain-concept", async (req, res) => {
  const { questionId, studentAnswer = "" } = req.body;

  const record = getQuestionById(questionId);
  if (!record) {
    return res.status(404).json({ error: "Question not found." });
  }

  const subject = SYLLABI[record.subject_code];

  const systemPrompt = `You are a supportive Cambridge IGCSE ${subject.name} (${subject.code}) Extended tutor helping a student understand the underlying concept behind a question they got wrong.

RULES:
1. Explain the core syllabus concept, rule, formula relationship, or scientific principle tested by the question.
2. Address the likely misconception behind the student's wrong answer if one is provided.
3. Give a short, clear rule of thumb or conceptual intuition—DO NOT dump the complete step-by-step worked solution for this exact question so the student still gets value from "Check Working".
4. Wrap all math, chemical formulas, and units in $...$.
5. Return ONLY valid JSON:
{
  "concept_title": "Short title of the underlying IGCSE concept",
  "explanation": "Clear 3-5 sentence concept breakdown with LaTeX formatting.",
  "common_pitfall": "One concise tip on what Extended candidates commonly miss here."
}`;

  try {
    const { data: parsed } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Subject: ${subject.name} (${subject.code}) Extended
Topic: ${record.topic_id}
Question: ${record.question}
Student's Answer: ${studentAnswer || "(blank)"}`,
      temperature: 0.4,
    });

    res.json({
      concept_title: parsed.concept_title,
      explanation: parsed.explanation,
      common_pitfall: parsed.common_pitfall,
    });
  } catch (err) {
    console.error("Explain concept error:", err);
    res.status(500).json({ error: "Failed to load concept explanation. Please try again." });
  }
});

// POST /api/check-working - Mark step-by-step working like a Cambridge examiner (M/A/B marks) + full model solution
app.post("/api/check-working", async (req, res) => {
  const { questionId, studentAnswer = "", studentWorking = "" } = req.body;

  if (!studentWorking.trim() && !studentAnswer.trim()) {
    return res.status(400).json({ error: "Please enter your working or final answer before checking working." });
  }

  const record = getQuestionById(questionId);
  if (!record) {
    return res.status(404).json({ error: "Question not found." });
  }

  const subject = SYLLABI[record.subject_code];

  const systemPrompt = `You are a Senior Cambridge IGCSE ${subject.name} (${subject.code}) Extended Examiner marking a candidate's working and final answer against the official mark scheme.

EXAMINER MARKING RULES:
1. Award Method marks (M1, M2...), Independent marks (B1, B2...), and Accuracy marks (A1, A2...) strictly according to Cambridge marking principles:
   - Award M marks if the student shows a valid method/formula substitution even if an arithmetic slip occurs later (follow-through / ft where appropriate).
   - A marks depend on the preceding M mark(s) being earned AND an accurate result (accept equivalent forms like 0.5 and 1/2, or 3 s.f. rounding).
   - If the student gave no working or blank working, evaluate whatever is present in their final answer box against the mark scheme (note that in IGCSE, a correct final answer with no working usually scores full marks unless the question says "Show that", in which case working is mandatory).
2. Point out the exact line or step where the student went wrong or lost marks.
3. Wrap all math/chemical formulas/units in $...$.
4. Return ONLY valid JSON matching this schema:
{
  "marks_awarded": 2,
  "total_marks": ${record.marks},
  "is_fully_correct": false,
  "mark_breakdown": [
    {
      "code": "M1",
      "earned": true,
      "criterion": "What the mark was for",
      "comment": "Specific comment on the student's work for this mark"
    }
  ],
  "examiner_summary": "Concise, encouraging 2-3 sentence summary explaining exactly where marks were earned or lost."
}`;

  try {
    const { data: parsed } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Question (${record.marks} marks): ${record.question}
Official Correct Answer: ${record.correct_answer}
Official Mark Scheme: ${JSON.stringify(record.mark_scheme)}
Model Solution: ${record.model_solution}

Student's Working:
${studentWorking.trim() || "(No working provided)"}

Student's Final Answer:
${studentAnswer.trim() || "(No final answer provided)"}`,
      temperature: 0,
    });

    const marksAwarded = Math.min(record.marks, Math.max(0, Number(parsed.marks_awarded) || 0));
    const isFullyCorrect = marksAwarded === record.marks;

    const stats = recordAttempt({
      questionId: record.id,
      subjectCode: record.subject_code,
      isCorrect: isFullyCorrect,
      marksEarned: marksAwarded,
      marksPossible: record.marks,
    });

    res.json({
      marks_awarded: marksAwarded,
      total_marks: record.marks,
      is_fully_correct: isFullyCorrect,
      mark_breakdown: parsed.mark_breakdown,
      examiner_summary: parsed.examiner_summary,
      correct_answer: record.correct_answer,
      model_solution: record.model_solution,
      stats,
    });
  } catch (err) {
    console.error("Check working error:", err);
    res.status(500).json({ error: "Failed to grade working. Please try again." });
  }
});

app.listen(PORT, () => {
  console.log(`IGCSE Practice server running on http://localhost:${PORT}`);
});
