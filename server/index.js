import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { SYLLABI } from "./syllabus.js";
import { generateStructuredJSON } from "./ai.js";
import {
  getAllStats,
  getRecentQuestions,
  getSavedUnansweredQuestion,
  markQuestionSkipped,
  saveGeneratedQuestion,
  getQuestionById,
  recordAttempt,
  resetSubjectStats,
  getOrCreateActiveSession,
  createNewSession,
  getSessionsWithScores,
  getSessionQuestions,
} from "./db.js";

dotenv.config();

if (
  !process.env.GEMINI_API_KEY &&
  !process.env.GROQ_API_KEY &&
  !process.env.ILMU_API_KEY
) {
  console.error(
    "ERROR: Set GEMINI_API_KEY and/or GROQ_API_KEY in server/.env"
  );
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3001;
const MAX_GENERATION_ATTEMPTS = 3;

app.use(cors());
app.use(express.json());

function buildQuestionSystemPrompt({
  subject,
  topic,
  difficulty,
  avoidanceBlock,
  correctionBlock = "",
}) {
  const topicScopeText = topic.scope || topic.description;

  return `You are a Senior Principal Examiner for Cambridge Assessment International Education (CAIE) IGCSE ${subject.name} (${subject.code}), ${subject.tier}.

Your task is to write ONE authentic, exam-accurate Cambridge IGCSE question strictly within the syllabus scope of:
- Subject: ${subject.name} (${subject.code}) — ${subject.tier}
- Selected Topic: "${topic.name}"
- Topic Overview: ${topic.description}
- Detailed Cambridge IGCSE Syllabus Scope & Boundaries: ${topicScopeText}
- Target Difficulty: ${difficulty.toUpperCase()}

STRICT SYLLABUS & EXAM STANDARDS:
1. Align closely with the detailed Cambridge IGCSE syllabus scope above for "${topic.name}" in ${subject.name} (${subject.code}). Do NOT pull in A-Level, IB Higher, university, or out-of-syllabus concepts, formulas, or techniques.
2. Stay strictly within "${topic.name}" — do NOT drift into unrelated topics or other subjects' specific subtopics.
3. Allocate realistic marks between 2 and 6 marks depending on complexity and difficulty (${difficulty.toUpperCase()}).
4. Use official Cambridge command words accurately (e.g., Calculate, Determine, Show that, Explain, Deduce, State and explain, Solve, Simplify, Describe).
5. Format all mathematical expressions, equations, chemical formulas, ions, and units using clean LaTeX wrapped in $...$ for inline math or $$...$$ for display math (e.g., $x^2 - 5x + 6 = 0$, $\\text{H}_2\\text{SO}_4$, $3.2 \\times 10^4\\text{ m/s}$). Escape backslashes properly inside JSON strings. NEVER use \\[, \\], \\(, or \\) as delimiters.
6. Do NOT require external diagrams that aren't described completely in text—all measurements, coordinates, circuits, or experimental setups must be fully specified in words and math.
7. Return ONLY valid JSON matching this exact schema (no extra commentary or markdown):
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
Ensure the number of items in "mark_scheme" equals "marks", using standard Cambridge mark codes: M1/M2 (Method), A1/A2 (Accuracy), B1/B2 (Independent mark).${avoidanceBlock}${correctionBlock}`;
}

async function verifySyllabusScope({ subject, topic, difficulty, draft }) {
  const topicScopeText = topic.scope || topic.description;

  const scopeSystemPrompt = `You are a strict Cambridge IGCSE (${subject.code}) syllabus compliance checker. You are deliberately skeptical — when in doubt, mark something OUT of scope rather than letting it pass.

Verify whether a drafted exam question, its answer, AND its model solution are 100% aligned with:
- Subject: ${subject.name} (${subject.code}) — ${subject.tier}
- Selected Topic: "${topic.name}"
- Detailed Syllabus Scope: ${topicScopeText}
- Level: Cambridge IGCSE (NOT A-Level, NOT post-16/university, NOT outside the selected topic)

Mark "in_scope": false if ANY of the following apply:
- The question, answer, or model solution uses any term, formula, unit, or method outside the Cambridge IGCSE syllabus or outside "${topic.name}" as defined in the detailed syllabus scope above.
- It relies on techniques more advanced than Cambridge IGCSE level for this subject.
- It tests a different topic or sub-topic than "${topic.name}", even if loosely related.

Return ONLY valid JSON:
{
  "in_scope": true,
  "reason": "Short reason naming the specific term/method/concept that is the problem if out of scope, or 'Within IGCSE syllabus scope' if valid"
}`;

  try {
    const { data } = await generateStructuredJSON({
      systemPrompt: scopeSystemPrompt,
      userPrompt: `Target Difficulty: ${difficulty.toUpperCase()}
Topic Scope Being Checked Against: ${topicScopeText}
Draft Question: ${draft.question}
Draft Correct Answer: ${draft.correct_answer}
Draft Model Solution: ${draft.model_solution}
Draft Mark Scheme: ${JSON.stringify(draft.mark_scheme)}`,
      temperature: 0,
    });

    return {
      inScope: Boolean(data?.in_scope),
      reason: String(data?.reason || "Out of IGCSE syllabus scope"),
    };
  } catch (err) {
    console.warn("Scope check failed due to checker error:", err.message);
    // Fail SAFE, not open: an unverified draft should trigger a retry,
    // not be silently approved.
    return {
      inScope: false,
      reason: "Scope checker unavailable — treating as unverified",
    };
  }
}

// GET /api/stats - Retrieve per-subject score statistics
app.get("/api/stats", async (_req, res) => {
  try {
    res.json({ stats: await getAllStats() });
  } catch (err) {
    console.error("Stats error:", err);
    res.status(500).json({ error: "Failed to load statistics." });
  }
});

// POST /api/stats/reset - Reset score stats for a specific subject
app.post("/api/stats/reset", async (req, res) => {
  const { subjectCode } = req.body;
  if (!SYLLABI[subjectCode]) {
    return res.status(400).json({ error: "Invalid subject code." });
  }
  try {
    const stats = await resetSubjectStats(subjectCode);
    res.json({ stats });
  } catch (err) {
    console.error("Reset stats error:", err);
    res.status(500).json({ error: "Failed to reset statistics." });
  }
});

// GET /api/sessions?subjectCode=0580 - List sessions & per-session scores for a subject
app.get("/api/sessions", async (req, res) => {
  const { subjectCode } = req.query;
  if (!SYLLABI[subjectCode]) {
    return res.status(400).json({ error: "Invalid subject code." });
  }
  try {
    const activeSession = await getOrCreateActiveSession(subjectCode);
    const sessions = await getSessionsWithScores(subjectCode);
    res.json({ activeSessionId: activeSession.id, sessions });
  } catch (err) {
    console.error("Sessions error:", err);
    res.status(500).json({
      error: "Failed to load study sessions.",
      details: err?.message || String(err),
    });
  }
});

// POST /api/sessions - Start a new study session for a subject
app.post("/api/sessions", async (req, res) => {
  const { subjectCode, title } = req.body;
  if (!SYLLABI[subjectCode]) {
    return res.status(400).json({ error: "Invalid subject code." });
  }
  try {
    const newSession = await createNewSession(subjectCode, title);
    const sessions = await getSessionsWithScores(subjectCode);
    res.status(201).json({ session: newSession, sessions });
  } catch (err) {
    console.error("Create session error:", err);
    res.status(500).json({ error: "Failed to create study session." });
  }
});

// GET /api/sessions/:sessionId/questions - Review questions within a single session
app.get("/api/sessions/:sessionId/questions", async (req, res) => {
  const sessionId = Number(req.params.sessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return res.status(400).json({ error: "Invalid session ID." });
  }
  try {
    const questions = await getSessionQuestions(sessionId);
    res.json({ questions });
  } catch (err) {
    console.error("Session questions error:", err);
    res.status(500).json({ error: "Failed to load session questions." });
  }
});

// GET /api/syllabi - Return the full subject/topic syllabus data
app.get("/api/syllabi", (_req, res) => {
  res.json({ syllabi: SYLLABI });
});

// POST /api/generate - Return saved unanswered question for difficulty unless forceSkip=true
app.post("/api/generate", async (req, res) => {
  const {
    subjectCode,
    topicId,
    difficulty = "medium",
    sessionId,
    forceSkip = false,
    skipQuestionId = null,
  } = req.body;

  const subject = SYLLABI[subjectCode];
  if (!subject) {
    return res.status(400).json({ error: "Invalid subject selected." });
  }

  const isMixedAllTopics = topicId === "mixed-questions";
  const topic = isMixedAllTopics
    ? subject.topics[Math.floor(Math.random() * subject.topics.length)]
    : subject.topics.find((t) => t.id === topicId);

  if (!topic) {
    return res.status(400).json({ error: "Invalid topic selected." });
  }

  const storedTopicId = isMixedAllTopics ? "mixed-questions" : topic.id;
  const activeSession = sessionId
    ? { id: Number(sessionId) }
    : await getOrCreateActiveSession(subjectCode);

  try {
    if (forceSkip) {
      await markQuestionSkipped({
        questionId: skipQuestionId,
        subjectCode,
        topicId: storedTopicId,
        difficulty,
      });
    } else {
      const existing = await getSavedUnansweredQuestion({
        subjectCode,
        topicId: storedTopicId,
        difficulty,
        sessionId: activeSession.id,
      });

      if (existing) {
        return res.json({
          id: existing.id,
          sessionId: existing.session_id || activeSession.id,
          subjectCode: existing.subject_code,
          topicId: existing.topic_id,
          sampledTopicName:
            storedTopicId === "mixed-questions" ? topic.name : undefined,
          difficulty: existing.difficulty,
          question: existing.question_text,
          marks: Number(existing.marks),
          cached: true,
          sessions: await getSessionsWithScores(subjectCode),
        });
      }
    }

    const previousQuestions = await getRecentQuestions(
      subjectCode,
      topic.id,
      25
    );
    const avoidanceBlock =
      previousQuestions.length > 0
        ? `\nDO NOT repeat or closely paraphrase any of these previously generated questions:\n${previousQuestions
            .map((q, i) => `${i + 1}. ${q.slice(0, 180)}...`)
            .join("\n")}`
        : "";

    const topicScopeText = topic.scope || topic.description;

    const userPrompt = `Generate a ${difficulty.toUpperCase()} difficulty Cambridge IGCSE ${subject.name} (${subject.code}) question strictly for the topic: "${topic.name}".

Detailed syllabus scope for this topic: ${topicScopeText}

Stay strictly within this scope — do not include any concept, formula, or method not covered by it.`;

    let parsed = null;
    let provider = null;
    let correctionBlock = "";
    let lastReason = "";
    let verified = false;

    for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt++) {
      const result = await generateStructuredJSON({
        systemPrompt: buildQuestionSystemPrompt({
          subject,
          topic,
          difficulty,
          avoidanceBlock,
          correctionBlock,
        }),
        userPrompt,
        temperature: attempt === 1 ? 0.45 : 0.25,
      });

      const scopeResult = await verifySyllabusScope({
        subject,
        topic,
        difficulty,
        draft: result.data,
      });

      // Always keep the latest draft as a fallback in case every attempt fails.
      parsed = result.data;
      provider = result.provider;

      if (scopeResult.inScope) {
        verified = true;
        break;
      }

      lastReason = scopeResult.reason;
      console.warn(
        `Attempt ${attempt} out of scope for ${subject.code}/${topic.id}: ${lastReason}`
      );
      correctionBlock = `\nIMPORTANT CORRECTION FROM PREVIOUS REJECTED DRAFT (attempt ${attempt}): ${lastReason}. Revise so it stays strictly within Cambridge IGCSE ${subject.code} "${topic.name}" scope. Do not repeat this mistake.`;
    }

    if (!verified) {
      console.warn(
        `Using best-effort draft for ${subject.code}/${topic.id} after ${MAX_GENERATION_ATTEMPTS} attempts. Last flagged reason: ${lastReason}`
      );
      // Uncomment to reject instead of serving an unverified question:
      // return res.status(503).json({
      //   error: "Could not generate a question within syllabus scope. Please try again.",
      // });
    }

    const questionId = await saveGeneratedQuestion({
      sessionId: activeSession.id,
      subjectCode,
      topicId: storedTopicId,
      difficulty,
      question: parsed.question,
      marks: Number(parsed.marks),
      correct_answer: parsed.correct_answer,
      model_solution: parsed.model_solution,
      mark_scheme: parsed.mark_scheme,
    });

    res.json({
      id: questionId,
      sessionId: activeSession.id,
      subjectCode,
      topicId: storedTopicId,
      sampledTopicName: isMixedAllTopics ? topic.name : undefined,
      difficulty,
      question: parsed.question,
      marks: Number(parsed.marks),
      provider,
      sessions: await getSessionsWithScores(subjectCode),
    });
  } catch (err) {
    console.error("Generate error:", err);
    res.status(500).json({
      error:
        "Failed to generate a question. Check your API keys in server/.env and try again.",
    });
  }
});

// POST /api/check-answer - Check final answer + return working steps with mark allocations
app.post("/api/check-answer", async (req, res) => {
  const { questionId, studentAnswer } = req.body;

  if (!studentAnswer || !studentAnswer.trim()) {
    return res
      .status(400)
      .json({ error: "Please enter a final answer first." });
  }

  const record = await getQuestionById(questionId);
  if (!record) {
    return res.status(404).json({ error: "Question not found." });
  }

  const subject = SYLLABI[record.subject_code];

  const systemPrompt = `You are a Cambridge IGCSE ${subject.name} (${subject.code}) Extended examiner grading a student's final answer and listing the working steps with their mark allocations from the mark scheme.

RULES:
1. Compare the student's final answer against the official correct answer and mark scheme.
2. Accept mathematically and scientifically equivalent forms unless the question specifically demanded a particular form (e.g., accept 0.5, 1/2, 50%; accept 2.50 or 2.5; accept equivalent algebraic forms; accept standard rounding to 3 significant figures for non-exact IGCSE answers; accept reasonable unit notation like m/s or m s^-1).
3. Provide a concise 1-2 sentence assessment of the final answer in "feedback".
4. In "step_marks", map each mark in the mark scheme (${record.marks} marks total) to a clear working step and its mark code (M1, M2, A1, A2, B1, etc.) so the student sees how marks are allocated per step.
5. Use $...$ for any LaTeX math, chemical formulas, or units. NEVER use \\[, \\], \\(, or \\) as delimiters.
6. Return ONLY valid JSON matching this schema:
{
  "is_correct": true,
  "feedback": "Brief 1-2 sentence assessment of the final answer.",
  "step_marks": [
    {
      "code": "M1",
      "step": "Working step description with LaTeX formula or substitution",
      "criterion": "What this mark rewards"
    }
  ]
}`;

  try {
    const { data: parsed } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Question (${record.marks} marks): ${record.question}
Official Correct Answer: ${record.correct_answer}
Official Mark Scheme: ${JSON.stringify(record.mark_scheme)}
Model Solution Steps: ${record.model_solution}
Student's Final Answer: ${studentAnswer}`,
      temperature: 0,
    });

    const isCorrect = Boolean(parsed.is_correct);

    const stats = await recordAttempt({
      questionId: record.id,
      subjectCode: record.subject_code,
      isCorrect,
      marksEarned: isCorrect ? record.marks : 0,
      marksPossible: record.marks,
      studentAnswer,
    });

    res.json({
      is_correct: isCorrect,
      correct_answer: record.correct_answer,
      feedback: parsed.feedback,
      step_marks: Array.isArray(parsed.step_marks)
        ? parsed.step_marks
        : record.mark_scheme,
      stats,
      sessions: await getSessionsWithScores(record.subject_code),
    });
  } catch (err) {
    console.error("Check answer error:", err);
    res
      .status(500)
      .json({ error: "Failed to evaluate answer. Please try again." });
  }
});

// POST /api/explain-concept - Deeper concept explanation for a wrong final answer (no full solution spoiler)
app.post("/api/explain-concept", async (req, res) => {
  const { questionId, studentAnswer = "" } = req.body;

  const record = await getQuestionById(questionId);
  if (!record) {
    return res.status(404).json({ error: "Question not found." });
  }

  const subject = SYLLABI[record.subject_code];

  const systemPrompt = `You are a supportive Cambridge IGCSE ${subject.name} (${subject.code}) Extended tutor helping a student understand the underlying concept behind a question they got wrong.

RULES:
1. Explain the core syllabus concept, rule, formula relationship, or scientific principle tested by the question.
2. Address the likely misconception behind the student's wrong answer if one is provided.
3. Give a short, clear rule of thumb or conceptual intuition—DO NOT dump the complete step-by-step worked solution for this exact question so the student still gets value from "Check Working".
4. Wrap all math, chemical formulas, and units in $...$. NEVER use \\[, \\], \\(, or \\) as delimiters.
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
    res.status(500).json({
      error: "Failed to load concept explanation. Please try again.",
    });
  }
});

// POST /api/check-working - Mark step-by-step working like a Cambridge examiner (M/A/B marks) + full model solution
app.post("/api/check-working", async (req, res) => {
  const { questionId, studentAnswer = "", studentWorking = "" } = req.body;

  if (!studentWorking.trim() && !studentAnswer.trim()) {
    return res.status(400).json({
      error:
        "Please enter your working or final answer before checking working.",
    });
  }

  const record = await getQuestionById(questionId);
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
3. Wrap all math/chemical formulas/units in $...$. NEVER use \\[, \\], \\(, or \\) as delimiters.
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

    const marksAwarded = Math.min(
      record.marks,
      Math.max(0, Number(parsed.marks_awarded) || 0)
    );
    const isFullyCorrect = marksAwarded === record.marks;

    const stats = await recordAttempt({
      questionId: record.id,
      subjectCode: record.subject_code,
      isCorrect: isFullyCorrect,
      marksEarned: marksAwarded,
      marksPossible: record.marks,
      studentAnswer,
      studentWorking,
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
      sessions: await getSessionsWithScores(record.subject_code),
    });
  } catch (err) {
    console.error("Check working error:", err);
    res.status(500).json({ error: "Failed to grade working. Please try again." });
  }
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`IGCSE Practice server running on http://localhost:${PORT}`);
  });
}

export default app;