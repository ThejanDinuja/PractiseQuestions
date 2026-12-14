import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { SYLLABI } from "./syllabus.js";
import { generateStructuredJSON } from "./ai.js";
import {
  vetQuestionsBatch,
  repairSingleQuestion,
  recheckQuestionsBatch,
} from "./vetting.js";
import {
  initDb,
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
  generateUniqueBatchId,
  saveBatchAnswerRecord,
  getSavedBatchPapers,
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
const MAX_BATCH_COUNT = 5;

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
      allowFallback: false,
    });

    return {
      inScope: Boolean(data?.in_scope),
      reason: String(data?.reason || "Out of IGCSE syllabus scope"),
    };
  } catch (err) {
    console.warn("Scope check failed due to checker error:", err.message);
    return {
      inScope: false,
      reason: "Scope checker unavailable — treating as unverified",
    };
  }
}

async function generateSingleScopedQuestion({
  subject,
  subjectCode,
  topicId,
  difficulty,
  sessionId,
  extraAvoidQuestions = [],
}) {
  const isMixedAllTopics = topicId === "mixed-questions";
  const topic = isMixedAllTopics
    ? subject.topics[Math.floor(Math.random() * subject.topics.length)]
    : subject.topics.find((t) => t.id === topicId);

  if (!topic) {
    const err = new Error("Invalid topic selected.");
    err.statusCode = 400;
    throw err;
  }

  const storedTopicId = isMixedAllTopics ? "mixed-questions" : topic.id;
  const previousQuestions = await getRecentQuestions(subjectCode, topic.id, 15);
  const combinedAvoid = [...extraAvoidQuestions, ...previousQuestions].slice(
    0,
    15
  );

  const avoidanceBlock =
    combinedAvoid.length > 0
      ? `\nDO NOT repeat or closely paraphrase any of these previously generated questions:\n${combinedAvoid
          .map((q, i) => `${i + 1}. ${q.slice(0, 150)}`)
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
  }

  const questionId = await saveGeneratedQuestion({
    sessionId,
    subjectCode,
    topicId: storedTopicId,
    difficulty,
    question: parsed.question,
    marks: Number(parsed.marks),
    correct_answer: parsed.correct_answer,
    model_solution: parsed.model_solution,
    mark_scheme: parsed.mark_scheme,
  });

  return {
    id: questionId,
    sessionId,
    subjectCode,
    topicId: storedTopicId,
    sampledTopicName: isMixedAllTopics ? topic.name : undefined,
    difficulty,
    question: parsed.question,
    marks: Number(parsed.marks),
    provider,
  };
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

// GET /api/questions/:questionId/solution - Reveal hidden answer, model solution, and mark scheme on demand
app.get("/api/questions/:questionId/solution", async (req, res) => {
  const questionId = Number(req.params.questionId);
  if (!Number.isInteger(questionId) || questionId <= 0) {
    return res.status(400).json({ error: "Invalid question ID." });
  }
  try {
    const record = await getQuestionById(questionId);
    if (!record) {
      return res.status(404).json({ error: "Question not found." });
    }
    res.json({
      id: record.id,
      marks: Number(record.marks),
      correct_answer: record.correct_answer,
      model_solution: record.model_solution,
      mark_scheme: record.mark_scheme,
    });
  } catch (err) {
    console.error("Reveal solution error:", err);
    res.status(500).json({ error: "Failed to load answer and solution." });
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

  const topicExists =
    topicId === "mixed-questions" ||
    subject.topics.some((t) => t.id === topicId);
  if (!topicExists) {
    return res.status(400).json({ error: "Invalid topic selected." });
  }

  const activeSession = sessionId
    ? { id: Number(sessionId) }
    : await getOrCreateActiveSession(subjectCode);

  try {
    if (forceSkip) {
      await markQuestionSkipped({
        questionId: skipQuestionId,
        subjectCode,
        topicId,
        difficulty,
      });
    } else {
      const existing = await getSavedUnansweredQuestion({
        subjectCode,
        topicId,
        difficulty,
        sessionId: activeSession.id,
      });

      if (existing) {
        return res.json({
          id: existing.id,
          sessionId: existing.session_id || activeSession.id,
          subjectCode: existing.subject_code,
          topicId: existing.topic_id,
          difficulty: existing.difficulty,
          question: existing.question_text,
          marks: Number(existing.marks),
          cached: true,
          sessions: await getSessionsWithScores(subjectCode),
        });
      }
    }

    const item = await generateSingleScopedQuestion({
      subject,
      subjectCode,
      topicId,
      difficulty,
      sessionId: activeSession.id,
    });

    res.json({
      ...item,
      sessions: await getSessionsWithScores(subjectCode),
    });
  } catch (err) {
    console.error("Generate error:", err);
    res.status(err.statusCode || 500).json({
      error:
        err.statusCode === 400
          ? err.message
          : "Failed to generate a question. Check your API keys/quotas in server/.env and try again.",
    });
  }
});

const MAX_EXAM_BATCH_COUNT = 20;
const BATCH_CHUNK_SIZE = 10;

const QUESTION_ANGLES = [
  "multi-step numerical calculation with unit conversion",
  "graph/data interpretation or proportional reasoning",
  "explain why/how using syllabus definitions and cause-effect",
  "compare two scenarios or predict what changes when a variable alters",
  "reverse/working-backwards problem (given final/intermediate value, find initial value)",
  "practical lab/experimental setup, error source, or measurement accuracy",
];

function normalizeQuestionFingerprint(text = "") {
  return String(text)
    .toLowerCase()
    .replace(/\$[^$]*\$/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(
      /\b(calculate|find|determine|state|explain|show|that|the|a|an|of|in|for|is|are|what|given)\b/g,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();
}

function isTooSimilarToPool(candidateText, pool) {
  const candFp = normalizeQuestionFingerprint(candidateText);
  if (!candFp) return false;
  const candTokens = new Set(candFp.split(" ").filter((t) => t.length > 2));
  if (candTokens.size === 0) return false;

  for (const existing of pool) {
    const existFp = normalizeQuestionFingerprint(existing);
    if (!existFp) continue;
    if (candFp === existFp) return true;

    const existTokens = new Set(existFp.split(" ").filter((t) => t.length > 2));
    if (existTokens.size === 0) continue;

    let overlap = 0;
    for (const tok of candTokens) {
      if (existTokens.has(tok)) overlap++;
    }
    const similarity = overlap / Math.min(candTokens.size, existTokens.size);
    if (similarity >= 0.75) return true;
  }
  return false;
}

async function generateExamPaperChunk({
  subject,
  topic,
  difficulty,
  count,
  startIndex = 0,
  avoidQuestions = [],
}) {
  const topicScopeText = topic.scope || topic.description;

  const slotPlan = Array.from({ length: count }, (_, idx) => {
    const qNum = startIndex + idx + 1;
    const angle = QUESTION_ANGLES[(qNum - 1) % QUESTION_ANGLES.length];
    const targetMarks = ((qNum + idx) % 4) + 2;
    return `  - Q${qNum}: ~${targetMarks} marks | Style: ${angle}`;
  }).join("\n");

  const avoidanceBlock =
    avoidQuestions.length > 0
      ? `\nDO NOT repeat or closely paraphrase any of these existing or already-planned questions (change the physical/chemical/math context, unknown quantity, and numbers completely):\n${avoidQuestions
          .slice(-30)
          .map((q, idx) => `${idx + 1}. ${q.slice(0, 150)}`)
          .join("\n")}`
      : "";

  const systemPrompt = `You are a Senior Principal Examiner for Cambridge Assessment International Education (CAIE) IGCSE ${subject.name} (${subject.code}), ${subject.tier}.

Your task is to generate an exam paper of ${count} distinct, non-repetitive Cambridge IGCSE questions strictly within:
- Subject: ${subject.name} (${subject.code}) — ${subject.tier}
- Topic Scope: "${topic.name}" — ${topic.description}
- Detailed Syllabus Scope & Boundaries: ${topicScopeText}
- Target Difficulty: ${difficulty.toUpperCase()}

VARIETY & ANTI-REPETITION RULES:
1. Every question in the batch MUST test a different sub-concept, unknown variable, real-world scenario, or command style. Never use the same scenario or identical sentence structure twice in a row.
2. Follow this per-question variety plan:
${slotPlan}
3. Stay strictly within Cambridge IGCSE ${subject.code} and "${topic.name}". Do NOT use A-Level, IB Higher, university, or out-of-syllabus concepts.
4. Each question must have realistic marks between 2 and 6 marks, with "mark_scheme" length equal to "marks" using standard Cambridge codes (M1, M2, A1, A2, B1, B2).
5. Double-check every question internally so its "correct_answer", "model_solution", and "mark_scheme" match the exact question text and numbers asked.
6. Use $...$ for inline math/chemical formulas/units and $$...$$ for display math. NEVER use \\[, \\], \\(, or \\).
7. Do NOT require unprovided diagrams—all values/conditions must be fully described in text.
8. Return ONLY valid JSON matching this exact schema:
{
  "questions": [
    {
      "topic_label": "Specific subtopic or topic name",
      "question": "Full exam question text",
      "marks": 4,
      "correct_answer": "Concise final answer with units",
      "model_solution": "Step-by-step full solution",
      "mark_scheme": [
        { "code": "M1", "criterion": "Method mark criterion" },
        { "code": "A1", "criterion": "Accuracy mark criterion" }
      ]
    }
  ]
}${avoidanceBlock}`;

  const userPrompt = `Generate ${count} varied, non-repetitive ${difficulty.toUpperCase()} difficulty Cambridge IGCSE ${subject.name} (${subject.code}) exam questions for "${topic.name}".${
    topic.id === "mixed-questions"
      ? " Spread questions across distinct topics in the syllabus with no two consecutive questions from the same topic."
      : ` Cover distinct sub-aspects within: ${topicScopeText}`
  }`;

  const { data, provider } = await generateStructuredJSON({
    systemPrompt,
    userPrompt,
    temperature: 0.7,
  });

  const list = Array.isArray(data?.questions) ? data.questions : [];
  if (list.length === 0) {
    throw new Error("Model did not return a valid questions array.");
  }

  return { questions: list.slice(0, count), provider };
}

// GET /api/exam/batches?subjectCode=0580 - Retrieve saved batch exam papers & answers from DB
app.get("/api/exam/batches", async (req, res) => {
  const { subjectCode } = req.query;
  if (!SYLLABI[subjectCode]) {
    return res.status(400).json({ error: "Invalid subject code." });
  }
  try {
    const batches = await getSavedBatchPapers(subjectCode);
    res.json({ batches });
  } catch (err) {
    console.error("Get saved batches error:", err);
    res.status(500).json({ error: "Failed to load saved batch exam papers." });
  }
});

// POST /api/exam/generate - Save every generated question immediately with unique batchId & questionNumber,
// then vet the batch for discrepancies, attempt up to 2 targeted repairs per flagged question, and
// scrap any question still invalid after repairs.
app.post("/api/exam/generate", async (req, res) => {
  const {
    subjectCode,
    topicId = "mixed-questions",
    difficulty = "mixed",
    sessionId,
    count = 5,
  } = req.body;

  const subject = SYLLABI[subjectCode];
  if (!subject) {
    return res.status(400).json({ error: "Invalid subject selected." });
  }

  const isMixedAllTopics = !topicId || topicId === "mixed-questions";
  const topic = isMixedAllTopics
    ? {
        id: "mixed-questions",
        name: "Mixed Questions",
        description: `Questions across ${subject.name} (${subject.code})`,
        scope: subject.topics.map((t) => `${t.name}: ${t.description}`).join(" | "),
      }
    : subject.topics.find((t) => t.id === topicId);

  if (!topic) {
    return res.status(400).json({ error: "Invalid topic selected." });
  }

  const totalRequested = Math.min(
    MAX_EXAM_BATCH_COUNT,
    Math.max(1, Number(count) || 5)
  );

  const activeSession = sessionId
    ? { id: Number(sessionId) }
    : await getOrCreateActiveSession(subjectCode);

  const batchId = generateUniqueBatchId(subjectCode);
  const savedPaperQuestions = [];

  try {
    const recentDbQuestions = await getRecentQuestions(
      subjectCode,
      isMixedAllTopics ? subject.topics[0]?.id || "1" : topic.id,
      20
    );
    const avoidPool = [...recentDbQuestions];
    let lastProvider = null;

    let remaining = totalRequested;
    while (remaining > 0) {
      const chunkCount = Math.min(BATCH_CHUNK_SIZE, remaining);
      const { questions: chunkDrafts, provider } = await generateExamPaperChunk({
        subject,
        topic,
        difficulty,
        count: chunkCount,
        startIndex: savedPaperQuestions.length,
        avoidQuestions: avoidPool,
      });
      lastProvider = provider;

      let acceptedInChunk = 0;
      for (const draft of chunkDrafts) {
        if (!draft?.question || !draft?.correct_answer) continue;
        if (isTooSimilarToPool(draft.question, avoidPool)) continue;

        const questionNumber = savedPaperQuestions.length + 1;
        const marks = Math.min(6, Math.max(1, Number(draft.marks) || 2));
        const markScheme =
          Array.isArray(draft.mark_scheme) && draft.mark_scheme.length > 0
            ? draft.mark_scheme
            : Array.from({ length: marks }, (_, idx) => ({
                code: idx === marks - 1 ? "A1" : `M${idx + 1}`,
                criterion: draft.model_solution || draft.correct_answer,
              }));

        const qTopicId = isMixedAllTopics ? "mixed-questions" : topic.id;
        const questionId = await saveGeneratedQuestion({
          sessionId: activeSession.id,
          batchId,
          questionNumber,
          subjectCode,
          topicId: qTopicId,
          difficulty,
          question: draft.question,
          marks,
          correct_answer: draft.correct_answer,
          model_solution: draft.model_solution || draft.correct_answer,
          mark_scheme: markScheme,
        });

        avoidPool.push(draft.question);
        acceptedInChunk++;

        // Keep the full draft (_draft) temporarily so the vetting/repair step
        // below has the answer/solution/mark scheme to check against. It is
        // deleted before the response is sent, since answers stay hidden
        // until End Paper.
        savedPaperQuestions.push({
          id: questionId,
          batchId,
          questionNumber,
          topicLabel: draft.topic_label || topic.name,
          question: draft.question,
          marks,
          _draft: {
            question: draft.question,
            correct_answer: draft.correct_answer,
            model_solution: draft.model_solution || draft.correct_answer,
            mark_scheme: markScheme,
          },
        });

        if (savedPaperQuestions.length >= totalRequested) break;
      }

      remaining = totalRequested - savedPaperQuestions.length;
      if (acceptedInChunk === 0) break;
    }

    if (savedPaperQuestions.length === 0) {
      return res
        .status(500)
        .json({ error: "Failed to generate exam paper questions." });
    }

    // --- Vetting + repair + scrap pass ---
    try {
      const { verdicts } = await vetQuestionsBatch({
        questions: savedPaperQuestions.map((q, idx) => ({
          ...q,
          questionNumber: q.questionNumber || idx + 1,
          difficulty,
          correct_answer: q._draft?.correct_answer || "",
          model_solution: q._draft?.model_solution || "",
          mark_scheme: q._draft?.mark_scheme || [],
        })),
        subject,
        difficulty,
      });

      const verdictByNum = new Map(
        verdicts.map((v) => [Number(v.question_number), v])
      );

      for (let i = 0; i < savedPaperQuestions.length; i++) {
        const qItem = savedPaperQuestions[i];
        const qNum = qItem.questionNumber || i + 1;
        let verdict = verdictByNum.get(qNum) || { valid: true, mistake: "" };
        let draft = qItem._draft;
        let repairAttempts = 0;

        while (!verdict.valid && repairAttempts < 2) {
          repairAttempts += 1;
          try {
            const repaired = await repairSingleQuestion({
              originalQuestion: draft,
              mistake: verdict.mistake,
              subject,
              topic,
              difficulty,
              attempt: repairAttempts,
            });

            if (repaired?.question && repaired?.correct_answer) {
              draft = {
                ...draft,
                ...repaired,
                marks: Math.min(
                  6,
                  Math.max(1, Number(repaired.marks) || qItem.marks || 2)
                ),
              };

              await saveGeneratedQuestion({
                id: qItem.id,
                sessionId: activeSession.id,
                batchId,
                questionNumber: qNum,
                subjectCode,
                topicId: isMixedAllTopics ? "mixed-questions" : topic.id,
                difficulty,
                question: draft.question,
                marks: draft.marks,
                correct_answer: draft.correct_answer,
                model_solution: draft.model_solution || draft.correct_answer,
                mark_scheme: draft.mark_scheme,
                scrapped: false,
                vetting_note: "",
              });

              const singleCheck = await vetQuestionsBatch({
                questions: [{ ...draft, questionNumber: qNum }],
                subject,
                difficulty,
              });
              verdict = singleCheck.verdicts[0] || { valid: true, mistake: "" };
            } else {
              verdict = {
                valid: false,
                mistake: verdict.mistake || "Repair produced incomplete output.",
              };
            }
          } catch (repairErr) {
            console.warn(
              `Repair attempt ${repairAttempts} for Q${qNum} failed:`,
              repairErr.message
            );
            verdict = {
              valid: false,
              mistake: verdict.mistake || repairErr.message,
            };
          }
        }

        if (!verdict.valid) {
          const scrapMessage = "Question was scrapped due to discrepancies";
          await saveGeneratedQuestion({
            id: qItem.id,
            sessionId: activeSession.id,
            batchId,
            questionNumber: qNum,
            subjectCode,
            topicId: isMixedAllTopics ? "mixed-questions" : topic.id,
            difficulty,
            question: scrapMessage,
            marks: 0,
            correct_answer: scrapMessage,
            model_solution: verdict.mistake || scrapMessage,
            mark_scheme: [],
            scrapped: true,
            vetting_note: verdict.mistake || scrapMessage,
          });

          savedPaperQuestions[i] = {
            ...qItem,
            question: scrapMessage,
            marks: 0,
            scrapped: true,
            vettingNote: verdict.mistake || "",
            repairAttempts,
          };
        } else {
          savedPaperQuestions[i] = {
            ...qItem,
            topicLabel: draft.topic_label || qItem.topicLabel,
            question: draft.question,
            marks: draft.marks,
            scrapped: false,
            repairAttempts,
          };
        }

        delete savedPaperQuestions[i]._draft;
      }
    } catch (vetErr) {
      // If vetting itself fails entirely, don't block the whole paper —
      // log it and serve the unvetted questions rather than erroring out.
      console.warn(
        "Batch vetting step failed; serving unvetted questions:",
        vetErr.message
      );
      for (const q of savedPaperQuestions) delete q._draft;
    }

    const totalMarks = savedPaperQuestions.reduce(
      (sum, q) => sum + Number(q.marks || 0),
      0
    );

    res.json({
      paperId: batchId,
      batchId,
      sessionId: activeSession.id,
      subjectCode,
      topicId: isMixedAllTopics ? "mixed-questions" : topic.id,
      topicName: topic.name,
      difficulty,
      totalMarks,
      provider: lastProvider,
      questions: savedPaperQuestions,
      sessions: await getSessionsWithScores(subjectCode),
    });
  } catch (err) {
    console.error("Exam paper generate error:", err);
    res.status(500).json({
      error:
        savedPaperQuestions.length > 0
          ? `Saved ${savedPaperQuestions.length} questions under batch ${batchId} before encountering an error.`
          : "Failed to generate batch exam paper. Check API keys, quotas, or try a smaller question count.",
      batchId,
      partialQuestions: savedPaperQuestions.map((q) => {
        const { _draft, ...rest } = q;
        return rest;
      }),
    });
  }
});

// Coalesce concurrent recheck calls within 80ms into one batched AI call,
// so multiple near-simultaneous recheck requests don't each trigger a
// separate AI call, while each caller still only gets results for the
// question(s) it actually asked about.
let pendingRecheckQueue = [];
let pendingRecheckTimer = null;

function enqueueBatchedRecheck(items, subject) {
  return new Promise((resolve, reject) => {
    pendingRecheckQueue.push({ items, subject, resolve, reject });
    if (pendingRecheckTimer) return;

    pendingRecheckTimer = setTimeout(async () => {
      const batch = pendingRecheckQueue;
      pendingRecheckQueue = [];
      pendingRecheckTimer = null;

      try {
        const activeSubject = batch[0]?.subject;
        const mergedItems = [];
        const seenIds = new Set();

        for (const entry of batch) {
          for (const it of entry.items) {
            const key = String(it.questionId ?? it.questionNumber);
            if (!seenIds.has(key)) {
              seenIds.add(key);
              mergedItems.push(it);
            }
          }
        }

        const results = await recheckQuestionsBatch({
          items: mergedItems,
          subject: activeSubject,
        });

        const byId = new Map(results.map((r) => [Number(r.questionId), r]));
        const byNum = new Map(results.map((r) => [Number(r.questionNumber), r]));

        for (const entry of batch) {
          const matched = entry.items.map(
            (it) =>
              byId.get(Number(it.questionId)) ||
              byNum.get(Number(it.questionNumber)) || {
                questionId: it.questionId,
                questionNumber: it.questionNumber,
                matchesCurrent: true,
                discrepancyReason: "",
                recheckedAnswer: it.verifiedAnswer,
                recheckedSolution: it.verifiedSolution,
                examinerNote: "Recheck completed.",
              }
          );
          entry.resolve(matched);
        }
      } catch (err) {
        for (const entry of batch) {
          entry.reject(err);
        }
      }
    }, 80);
  });
}

// POST /api/exam/recheck - Recheck specific question(s) in a batch without altering other questions
app.post("/api/exam/recheck", async (req, res) => {
  const { subjectCode, items = [] } = req.body;
  const subject = SYLLABI[subjectCode];
  if (!subject) {
    return res.status(400).json({ error: "Invalid subject selected." });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "No questions provided for recheck." });
  }

  try {
    const results = await enqueueBatchedRecheck(items, subject);
    res.json({ results });
  } catch (err) {
    console.error("Exam recheck error:", err);
    res.status(500).json({ error: "Failed to recheck question(s)." });
  }
});

// POST /api/exam/submit - End paper, cross-check answers against questions, and persist answers by batchId + questionId + questionNumber
app.post("/api/exam/submit", async (req, res) => {
  const { subjectCode, batchId: incomingBatchId = null, submissions = [] } = req.body;

  console.log("Exam submit received:", {
    subjectCode,
    batchId: incomingBatchId,
    submissionCount: Array.isArray(submissions) ? submissions.length : 0,
    questionIds: Array.isArray(submissions)
      ? submissions.map((s) => s.questionId)
      : [],
  });

  const subject = SYLLABI[subjectCode];
  if (!subject) {
    return res.status(400).json({ error: "Invalid subject selected." });
  }

  if (!Array.isArray(submissions) || submissions.length === 0) {
    return res.status(400).json({ error: "No exam submissions received." });
  }

  try {
    const itemsToGrade = [];
    const skippedSubmissions = [];

    for (let idx = 0; idx < submissions.length; idx++) {
      const sub = submissions[idx];
      const qId = Number(sub.questionId);

      if (!Number.isInteger(qId) || qId <= 0) {
        skippedSubmissions.push({
          index: idx,
          rawQuestionId: sub.questionId,
          reason: "questionId is not a positive integer",
        });
        continue;
      }

      const record = await getQuestionById(qId);
      if (!record) {
        skippedSubmissions.push({
          index: idx,
          questionId: qId,
          reason: "getQuestionById returned no matching row",
        });
        continue;
      }

      if (record.scrapped) {
        // Scrapped questions were never a valid exam item — skip grading
        // them but don't treat this as an error for the rest of the paper.
        continue;
      }

      itemsToGrade.push({
        record,
        batchId:
          sub.batchId ||
          record.batch_id ||
          incomingBatchId ||
          `batch_${subjectCode}_${record.id}`,
        questionNumber:
          Number(sub.questionNumber) ||
          Number(record.question_number) ||
          idx + 1,
        studentAnswer: String(sub.studentAnswer || "").trim(),
        studentWorking: String(sub.studentWorking || "").trim(),
      });
    }

    if (skippedSubmissions.length > 0) {
      console.warn("Exam submit: skipped submissions", skippedSubmissions);
    }

    if (itemsToGrade.length === 0) {
      return res.status(404).json({
        error: "No matching saved questions found for this paper.",
        debug: {
          submissionCount: submissions.length,
          skippedSubmissions,
        },
      });
    }

    const markingSystemPrompt = `You are a Senior Cambridge IGCSE ${subject.name} (${subject.code}) Extended Examiner and Chief Moderator.

For EACH question in the paper, you must:
1. CROSS-CHECK THE INTENDED ANSWER: Verify whether the drafted "official_correct_answer", "official_model_solution", and "official_mark_scheme" accurately match what the "question" actually asks. If there is any discrepancy, mistake, or ambiguity in the drafted answer/mark scheme, note it clearly in "cross_check" ("consistent": false, "note": "..."), compute the true intended answer for the question as written, and grade the student fairly against the true intended answer for that question. If consistent, set "consistent": true and "note": "Verified consistent with question".
2. MARK-BY-MARK BREAKDOWN: Evaluate the student's final answer and working mark-by-mark (M1, M2, A1, A2, B1, B2) totaling "total_marks". Award each mark only when its specific criterion is met (including follow-through only where valid).
3. Use $...$ for inline math/chemical formulas/units and $$...$$ for display math. NEVER use \\[, \\], \\(, or \\).
4. Return ONLY valid JSON matching this schema:
{
  "results": [
    {
      "question_id": 123,
      "marks_awarded": 3,
      "total_marks": 4,
      "is_fully_correct": false,
      "verified_answer": "Authoritative final answer matching the question",
      "verified_solution": "Clear step-by-step model solution matching the question",
      "cross_check": {
        "consistent": true,
        "note": "Verified consistent with question"
      },
      "mark_breakdown": [
        {
          "code": "M1",
          "earned": true,
          "criterion": "Mark criterion",
          "comment": "Why earned or not earned"
        }
      ],
      "examiner_comment": "Concise summary of performance on this question"
    }
  ]
}`;

    const payloadForAi = itemsToGrade.map(
      ({ record, batchId, questionNumber, studentAnswer, studentWorking }) => ({
        batch_id: batchId,
        question_number: questionNumber,
        question_id: record.id,
        topic_id: record.topic_id,
        difficulty: record.difficulty,
        question: record.question_text,
        total_marks: Number(record.marks),
        official_correct_answer: record.correct_answer,
        official_model_solution: record.model_solution,
        official_mark_scheme: record.mark_scheme,
        student_answer: studentAnswer || "(Blank)",
        student_working: studentWorking || "(Blank)",
      })
    );

    const { data: gradedData } = await generateStructuredJSON({
      systemPrompt: markingSystemPrompt,
      userPrompt: JSON.stringify({ questions: payloadForAi }),
      temperature: 0,
    });

    const aiMap = new Map(
      (Array.isArray(gradedData?.results) ? gradedData.results : []).map((r) => [
        Number(r.question_id),
        r,
      ])
    );

    let latestStats = null;
    let totalEarned = 0;
    let totalPossible = 0;
    const answerSheet = [];
    const resolvedBatchId = itemsToGrade[0]?.batchId || incomingBatchId || null;

    for (let i = 0; i < itemsToGrade.length; i++) {
      const {
        record,
        batchId,
        questionNumber,
        studentAnswer,
        studentWorking,
      } = itemsToGrade[i];
      const maxMarks = Number(record.marks);
      const g = aiMap.get(Number(record.id)) || {};

      const marksAwarded = Math.min(
        maxMarks,
        Math.max(0, Number(g.marks_awarded) || 0)
      );
      const isFullyCorrect = marksAwarded === maxMarks;

      totalEarned += marksAwarded;
      totalPossible += maxMarks;

      latestStats = await recordAttempt({
        questionId: record.id,
        subjectCode: record.subject_code,
        isCorrect: isFullyCorrect,
        marksEarned: marksAwarded,
        marksPossible: maxMarks,
        studentAnswer,
        studentWorking,
      });

      const breakdown =
        Array.isArray(g.mark_breakdown) && g.mark_breakdown.length > 0
          ? g.mark_breakdown
          : (record.mark_scheme || []).map((m, mIdx) => ({
              code: m.code || `M${mIdx + 1}`,
              earned: mIdx < marksAwarded,
              criterion: m.criterion || "Mark criterion",
              comment:
                mIdx < marksAwarded
                  ? "Criterion satisfied."
                  : "Criterion not met.",
            }));

      const verifiedAnswer = g.verified_answer || record.correct_answer;
      const verifiedSolution = g.verified_solution || record.model_solution;
      const crossCheck = g.cross_check || {
        consistent: true,
        note: "Verified consistent with question",
      };
      const examinerComment =
        g.examiner_comment ||
        (isFullyCorrect
          ? "Full marks earned."
          : "Review the mark scheme breakdown above.");

      await saveBatchAnswerRecord({
        batchId,
        questionId: record.id,
        questionNumber,
        subjectCode: record.subject_code,
        studentAnswer,
        studentWorking,
        verifiedAnswer,
        verifiedSolution,
        markBreakdown: breakdown,
        crossCheck,
        examinerComment,
        marksAwarded,
        totalMarks: maxMarks,
        isFullyCorrect,
      });

      answerSheet.push({
        batchId,
        questionNumber,
        questionId: record.id,
        topicId: record.topic_id,
        question: record.question_text,
        studentAnswer,
        studentWorking,
        marksAwarded,
        totalMarks: maxMarks,
        isFullyCorrect,
        verifiedAnswer,
        verifiedSolution,
        crossCheck,
        markBreakdown: breakdown,
        examinerComment,
      });
    }

    res.json({
      batchId: resolvedBatchId,
      totalEarned,
      totalPossible,
      percentage:
        totalPossible > 0 ? Math.round((totalEarned / totalPossible) * 100) : 0,
      answerSheet,
      stats: latestStats,
      sessions: await getSessionsWithScores(subjectCode),
    });
  } catch (err) {
    console.error("Exam submit error:", err);
    res.status(500).json({
      error: "Failed to grade exam paper. Please try again.",
    });
  }
});

// POST /api/generate-batch - Generate N questions & answers (stored in DB, kept hidden until requested)
app.post("/api/generate-batch", async (req, res) => {
  const {
    subjectCode,
    topicId,
    difficulty = "medium",
    sessionId,
    count = 3,
  } = req.body;

  const subject = SYLLABI[subjectCode];
  if (!subject) {
    return res.status(400).json({ error: "Invalid subject selected." });
  }

  const topicExists =
    topicId === "mixed-questions" ||
    subject.topics.some((t) => t.id === topicId);
  if (!topicExists) {
    return res.status(400).json({ error: "Invalid topic selected." });
  }

  const requestedCount = Math.min(
    MAX_BATCH_COUNT,
    Math.max(1, Number(count) || 1)
  );
  const activeSession = sessionId
    ? { id: Number(sessionId) }
    : await getOrCreateActiveSession(subjectCode);

  const generated = [];

  try {
    for (let i = 0; i < requestedCount; i++) {
      const item = await generateSingleScopedQuestion({
        subject,
        subjectCode,
        topicId,
        difficulty,
        sessionId: activeSession.id,
        extraAvoidQuestions: generated.map((g) => g.question),
      });
      generated.push(item);
    }

    res.json({
      sessionId: activeSession.id,
      questions: generated,
      sessions: await getSessionsWithScores(subjectCode),
    });
  } catch (err) {
    console.error("Batch generate error:", err);
    res.status(err.statusCode || 500).json({
      error:
        generated.length > 0
          ? `Generated ${generated.length} of ${requestedCount} questions before hitting a rate limit or provider error.`
          : "Failed to generate question set. Check your API keys/quotas and try again.",
      partialQuestions: generated,
      sessions: await getSessionsWithScores(subjectCode),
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
4. In "step_marks", map each mark in the mark scheme (${record.marks} marks total) to a clear working step and its mark code (M1, M2, A1, A2, B1, B2, etc.) so the student sees how marks are allocated per step.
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
    const { data: result } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Question (${record.marks} marks): ${record.question_text}
Official Final Answer: ${record.correct_answer}
Model Solution: ${record.model_solution}
Mark Scheme: ${JSON.stringify(record.mark_scheme)}
Student's Final Answer: ${studentAnswer}`,
      temperature: 0,
    });

    const isCorrect = Boolean(result.is_correct);
    const marksEarned = isCorrect ? Number(record.marks) : 0;
    const updatedStats = await recordAttempt({
      questionId: record.id,
      subjectCode: record.subject_code,
      isCorrect,
      marksEarned,
      marksPossible: Number(record.marks),
      studentAnswer,
    });

    const stepMarks =
      Array.isArray(result.step_marks) && result.step_marks.length > 0
        ? result.step_marks
        : (record.mark_scheme || []).map((m, idx) => ({
            code: m.code || `M${idx + 1}`,
            step: record.model_solution,
            criterion: m.criterion,
          }));

    res.json({
      is_correct: isCorrect,
      correct_answer: record.correct_answer,
      feedback: result.feedback,
      step_marks: stepMarks,
      stats: updatedStats,
      sessions: await getSessionsWithScores(record.subject_code),
    });
  } catch (err) {
    console.error("Check answer error:", err);
    res.status(500).json({ error: "Failed to evaluate your answer." });
  }
});

// POST /api/explain-concept - Explain the underlying concept & pitfall when a student gets a question wrong
app.post("/api/explain-concept", async (req, res) => {
  const { questionId, studentAnswer = "" } = req.body;

  const record = await getQuestionById(questionId);
  if (!record) {
    return res.status(404).json({ error: "Question not found." });
  }

  const subject = SYLLABI[record.subject_code];
  const topic =
    subject?.topics.find((t) => t.id === record.topic_id) || {
      name: record.topic_id,
      description: "",
      scope: "",
    };

  const systemPrompt = `You are a patient, insightful Cambridge IGCSE ${subject.name} (${subject.code}) tutor helping a student understand WHY an answer works conceptually after getting a question wrong.

RULES:
1. Focus on the underlying concept, rule, or relationship behind the question—do NOT just repeat the step-by-step calculation.
2. Keep "concept_title" concise (3-7 words).
3. Keep "explanation" clear, structured, and easy to grasp at IGCSE level (2-4 sentences or short points).
4. Include "common_pitfall" highlighting a frequent student mistake on this concept.
5. Format all math, chemical formulas, and units using $...$ or $$...$$. NEVER use \\[, \\], \\(, or \\).
6. Return ONLY valid JSON matching this schema:
{
  "concept_title": "Short title of the underlying concept",
  "explanation": "Clear conceptual explanation of why the rule/principle applies here",
  "common_pitfall": "Common mistake students make with this concept"
}`;

  try {
    const { data } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Subject: ${subject.name} (${subject.code})
Topic: ${topic.name}
Question: ${record.question_text}
Student's Answer: ${studentAnswer || "(none)"}
Official Answer: ${record.correct_answer}
Model Solution: ${record.model_solution}`,
      temperature: 0.3,
    });

    res.json({
      concept_title: data.concept_title || topic.name,
      explanation: data.explanation || record.model_solution,
      common_pitfall: data.common_pitfall || "",
    });
  } catch (err) {
    console.error("Explain concept error:", err);
    res
      .status(500)
      .json({ error: "Failed to generate concept explanation." });
  }
});

// POST /api/check-working - Mark step-by-step working against the Cambridge mark scheme
app.post("/api/check-working", async (req, res) => {
  const { questionId, studentAnswer = "", studentWorking = "" } = req.body;

  if (!studentWorking.trim() && !studentAnswer.trim()) {
    return res.status(400).json({
      error: "Please enter your working steps or final answer first.",
    });
  }

  const record = await getQuestionById(questionId);
  if (!record) {
    return res.status(404).json({ error: "Question not found." });
  }

  const subject = SYLLABI[record.subject_code];

  const systemPrompt = `You are a strict yet fair Cambridge IGCSE ${subject.name} (${subject.code}) Extended senior examiner marking a student's working and final answer against an official mark scheme.

RULES:
1. Evaluate EVERY mark item in the provided mark scheme (total possible marks = ${record.marks}).
2. Award a mark ("earned": true) ONLY when the student's working or final answer satisfies that criterion (or follows valid follow-through where Cambridge mark schemes allow FT).
3. Be generous with equivalent mathematical/scientific notation and 3-sig-fig rounding where standard in IGCSE.
4. "marks_awarded" MUST equal the exact count of items with "earned": true and MUST be between 0 and ${record.marks}.
5. "is_fully_correct" is true ONLY when "marks_awarded" === ${record.marks}.
6. Use $...$ for any LaTeX math, chemical formulas, or units. NEVER use \\[, \\], \\(, or \\) as delimiters.
7. Return ONLY valid JSON matching this schema:
{
  "marks_awarded": 3,
  "total_marks": ${record.marks},
  "is_fully_correct": false,
  "examiner_summary": "Overall examiner feedback on method, accuracy, and presentation.",
  "mark_breakdown": [
    {
      "code": "M1",
      "earned": true,
      "criterion": "Criterion from mark scheme",
      "comment": "Specific feedback on whether and why the student earned or missed this mark"
    }
  ]
}`;

  try {
    const { data: graded } = await generateStructuredJSON({
      systemPrompt,
      userPrompt: `Question (${record.marks} marks): ${record.question_text}
Official Final Answer: ${record.correct_answer}
Official Model Solution: ${record.model_solution}
Official Mark Scheme: ${JSON.stringify(record.mark_scheme)}

Student's Working:
${studentWorking || "(No separate working steps provided)"}

Student's Final Answer:
${studentAnswer || "(No separate final answer provided)"}`,
      temperature: 0,
    });

    const maxMarks = Number(record.marks);
    const breakdown = Array.isArray(graded.mark_breakdown)
      ? graded.mark_breakdown
      : [];
    const earnedCount = breakdown.length
      ? breakdown.filter((item) => Boolean(item.earned)).length
      : Number(graded.marks_awarded) || 0;
    const marksAwarded = Math.min(maxMarks, Math.max(0, earnedCount));
    const isFullyCorrect = marksAwarded === maxMarks;

    const updatedStats = await recordAttempt({
      questionId: record.id,
      subjectCode: record.subject_code,
      isCorrect: isFullyCorrect,
      marksEarned: marksAwarded,
      marksPossible: maxMarks,
      studentAnswer,
      studentWorking,
    });

    res.json({
      marks_awarded: marksAwarded,
      total_marks: maxMarks,
      is_fully_correct: isFullyCorrect,
      examiner_summary: graded.examiner_summary,
      mark_breakdown: breakdown,
      model_solution: record.model_solution,
      correct_answer: record.correct_answer,
      stats: updatedStats,
      sessions: await getSessionsWithScores(record.subject_code),
    });
  } catch (err) {
    console.error("Check working error:", err);
    res
      .status(500)
      .json({ error: "Failed to evaluate working with the mark scheme." });
  }
});

// Catch-all JSON error handler: ensures any unhandled error (e.g. a thrown
// error from a route that isn't wrapped in try/catch, or an error passed to
// next()) still returns JSON instead of Express's default HTML error page,
// which the frontend can't parse.
app.use((err, _req, res, _next) => {
  console.error("Unhandled Express error:", err);
  res.status(500).json({ error: err?.message || "Internal server error" });
});

async function startServer() {
  try {
    await initDb();
  } catch (err) {
    console.error("FATAL: Failed to initialize database tables:", err.message);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`IGCSE Practice server running on http://localhost:${PORT}`);
  });
}

startServer();