import crypto from "crypto";
import { Pool } from "pg";
import dotenv from "dotenv";

dotenv.config();

if (!process.env.DATABASE_URL) {
  console.error(
    "FATAL: DATABASE_URL is not set. The app cannot persist data without a database. " +
      "Set DATABASE_URL to a Postgres connection string in server/.env (locally) " +
      "and in your deployment platform's environment variables (e.g. Vercel)."
  );
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

export function generateUniqueBatchId(subjectCode = "EXAM") {
  const shortRand = crypto.randomBytes(4).toString("hex");
  return `batch_${subjectCode}_${Date.now()}_${shortRand}`;
}

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS study_sessions (
      id SERIAL PRIMARY KEY,
      subject_code TEXT NOT NULL,
      title TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS generated_questions (
      id SERIAL PRIMARY KEY,
      session_id INTEGER,
      batch_id TEXT,
      question_number INTEGER,
      subject_code TEXT NOT NULL,
      topic_id TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      question_text TEXT NOT NULL,
      marks INTEGER NOT NULL DEFAULT 2,
      correct_answer TEXT NOT NULL,
      model_solution TEXT NOT NULL,
      mark_scheme_json TEXT NOT NULL,
      skipped BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE generated_questions
    ADD COLUMN IF NOT EXISTS batch_id TEXT;
  `);
  await pool.query(`
    ALTER TABLE generated_questions
    ADD COLUMN IF NOT EXISTS question_number INTEGER;
  `);
  await pool.query(`
    ALTER TABLE generated_questions
    ADD COLUMN IF NOT EXISTS scrapped BOOLEAN DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE generated_questions
    ADD COLUMN IF NOT EXISTS vetting_note TEXT DEFAULT '';
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS exam_batch_answers (
      id SERIAL PRIMARY KEY,
      batch_id TEXT NOT NULL,
      question_id INTEGER NOT NULL REFERENCES generated_questions(id) ON DELETE CASCADE,
      question_number INTEGER NOT NULL,
      subject_code TEXT NOT NULL,
      student_answer TEXT DEFAULT '',
      student_working TEXT DEFAULT '',
      verified_answer TEXT NOT NULL,
      verified_solution TEXT NOT NULL,
      mark_breakdown_json TEXT NOT NULL,
      cross_check_json TEXT NOT NULL,
      examiner_comment TEXT DEFAULT '',
      marks_awarded INTEGER NOT NULL DEFAULT 0,
      total_marks INTEGER NOT NULL DEFAULT 0,
      is_fully_correct BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (batch_id, question_id)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS question_attempts (
      id SERIAL PRIMARY KEY,
      question_id INTEGER NOT NULL,
      subject_code TEXT NOT NULL,
      is_correct BOOLEAN NOT NULL,
      marks_earned INTEGER NOT NULL DEFAULT 0,
      marks_possible INTEGER NOT NULL DEFAULT 0,
      student_answer TEXT,
      student_working TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS subject_stats (
      subject_code TEXT PRIMARY KEY,
      attempted INTEGER NOT NULL DEFAULT 0,
      correct INTEGER NOT NULL DEFAULT 0,
      marks_earned INTEGER NOT NULL DEFAULT 0,
      marks_possible INTEGER NOT NULL DEFAULT 0
    );
  `);

  console.log("Database tables verified/created.");
}

/**
 * Saves a newly generated question, OR updates an existing one in place when
 * `id` is provided (used by the repair/vetting flow in index.js, which
 * re-saves a question after a targeted single-question repair, or marks it
 * scrapped after exhausting repair attempts).
 */
export async function saveGeneratedQuestion({
  id = null,
  sessionId = null,
  batchId = null,
  questionNumber = null,
  subjectCode,
  topicId,
  difficulty,
  question,
  marks,
  correct_answer,
  model_solution,
  mark_scheme,
  scrapped = false,
  vetting_note = "",
}) {
  const markSchemeJson = JSON.stringify(mark_scheme || []);

  if (id) {
    const res = await pool.query(
      `UPDATE generated_questions SET
        session_id = $1,
        batch_id = $2,
        question_number = $3,
        subject_code = $4,
        topic_id = $5,
        difficulty = $6,
        question_text = $7,
        marks = $8,
        correct_answer = $9,
        model_solution = $10,
        mark_scheme_json = $11,
        scrapped = $12,
        vetting_note = $13
      WHERE id = $14
      RETURNING id`,
      [
        sessionId,
        batchId,
        questionNumber,
        subjectCode,
        topicId,
        difficulty,
        question,
        marks,
        correct_answer,
        model_solution,
        markSchemeJson,
        scrapped,
        vetting_note,
        id,
      ]
    );
    return res.rows[0]?.id ?? id;
  }

  const res = await pool.query(
    `INSERT INTO generated_questions (
      session_id,
      batch_id,
      question_number,
      subject_code,
      topic_id,
      difficulty,
      question_text,
      marks,
      correct_answer,
      model_solution,
      mark_scheme_json,
      scrapped,
      vetting_note
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    RETURNING id`,
    [
      sessionId,
      batchId,
      questionNumber,
      subjectCode,
      topicId,
      difficulty,
      question,
      marks,
      correct_answer,
      model_solution,
      markSchemeJson,
      scrapped,
      vetting_note,
    ]
  );

  return res.rows[0].id;
}

export async function saveBatchAnswerRecord({
  batchId,
  questionId,
  questionNumber,
  subjectCode,
  studentAnswer = "",
  studentWorking = "",
  verifiedAnswer,
  verifiedSolution,
  markBreakdown = [],
  crossCheck = { consistent: true, note: "Verified consistent with question" },
  examinerComment = "",
  marksAwarded = 0,
  totalMarks = 0,
  isFullyCorrect = false,
}) {
  if (!batchId || !questionId) return null;

  const res = await pool.query(
    `INSERT INTO exam_batch_answers (
      batch_id,
      question_id,
      question_number,
      subject_code,
      student_answer,
      student_working,
      verified_answer,
      verified_solution,
      mark_breakdown_json,
      cross_check_json,
      examiner_comment,
      marks_awarded,
      total_marks,
      is_fully_correct
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    ON CONFLICT (batch_id, question_id)
    DO UPDATE SET
      question_number = EXCLUDED.question_number,
      student_answer = EXCLUDED.student_answer,
      student_working = EXCLUDED.student_working,
      verified_answer = EXCLUDED.verified_answer,
      verified_solution = EXCLUDED.verified_solution,
      mark_breakdown_json = EXCLUDED.mark_breakdown_json,
      cross_check_json = EXCLUDED.cross_check_json,
      examiner_comment = EXCLUDED.examiner_comment,
      marks_awarded = EXCLUDED.marks_awarded,
      total_marks = EXCLUDED.total_marks,
      is_fully_correct = EXCLUDED.is_fully_correct,
      created_at = NOW()
    RETURNING *`,
    [
      batchId,
      questionId,
      questionNumber,
      subjectCode,
      studentAnswer,
      studentWorking,
      verifiedAnswer,
      verifiedSolution,
      JSON.stringify(markBreakdown),
      JSON.stringify(crossCheck),
      examinerComment,
      marksAwarded,
      totalMarks,
      isFullyCorrect,
    ]
  );

  return res.rows[0];
}

export async function getSavedBatchPapers(subjectCode) {
  const qRes = await pool.query(
    `SELECT *
     FROM generated_questions
     WHERE subject_code = $1 AND batch_id IS NOT NULL
     ORDER BY created_at DESC, COALESCE(question_number, id) ASC`,
    [subjectCode]
  );

  const aRes = await pool.query(
    `SELECT *
     FROM exam_batch_answers
     WHERE subject_code = $1
     ORDER BY question_number ASC, id ASC`,
    [subjectCode]
  );

  const answerByKey = new Map();
  for (const row of aRes.rows) {
    answerByKey.set(`${row.batch_id}:${row.question_id}`, row);
  }

  const batchMap = new Map();
  for (const q of qRes.rows) {
    if (!batchMap.has(q.batch_id)) {
      batchMap.set(q.batch_id, {
        id: q.batch_id,
        batchId: q.batch_id,
        subjectCode: q.subject_code,
        topicId: q.topic_id,
        difficulty: q.difficulty,
        createdAt: q.created_at,
        questions: [],
        answerSheet: [],
      });
    }

    const qNum = q.question_number || batchMap.get(q.batch_id).questions.length + 1;
    const savedAns = answerByKey.get(`${q.batch_id}:${q.id}`);

    batchMap.get(q.batch_id).questions.push({
      id: q.id,
      batchId: q.batch_id,
      questionNumber: qNum,
      question: q.question_text,
      marks: Number(q.marks),
      scrapped: Boolean(q.scrapped),
    });

    if (savedAns) {
      let markBreakdown = [];
      let crossCheck = {
        consistent: true,
        note: "Verified consistent with question",
      };
      try {
        markBreakdown = JSON.parse(savedAns.mark_breakdown_json || "[]");
      } catch {}
      try {
        crossCheck = JSON.parse(savedAns.cross_check_json || "{}");
      } catch {}

      batchMap.get(q.batch_id).answerSheet.push({
        batchId: q.batch_id,
        questionNumber: savedAns.question_number || qNum,
        questionId: q.id,
        topicId: q.topic_id,
        question: q.question_text,
        scrapped: Boolean(q.scrapped),
        studentAnswer: savedAns.student_answer || "",
        studentWorking: savedAns.student_working || "",
        marksAwarded: Number(savedAns.marks_awarded || 0),
        totalMarks: Number(savedAns.total_marks || q.marks || 0),
        isFullyCorrect: Boolean(savedAns.is_fully_correct),
        verifiedAnswer: savedAns.verified_answer || q.correct_answer,
        verifiedSolution: savedAns.verified_solution || q.model_solution,
        crossCheck,
        markBreakdown,
        examinerComment: savedAns.examiner_comment || "",
      });
    } else if (q.scrapped) {
      // Scrapped questions never get a row in exam_batch_answers (they were
      // skipped during /api/exam/submit), so synthesize a placeholder entry
      // here so saved papers still remember and display the scrapped slot.
      batchMap.get(q.batch_id).answerSheet.push({
        batchId: q.batch_id,
        questionNumber: qNum,
        questionId: q.id,
        topicId: q.topic_id,
        question:
          q.question_text || "Question was scrapped due to discrepancies",
        scrapped: true,
        studentAnswer: "",
        studentWorking: "",
        marksAwarded: 0,
        totalMarks: 0,
        isFullyCorrect: false,
        verifiedAnswer: "Question was scrapped due to discrepancies",
        verifiedSolution:
          q.vetting_note || "Question was scrapped due to discrepancies",
        crossCheck: {
          consistent: false,
          note: q.vetting_note || "Question was scrapped due to discrepancies",
        },
        markBreakdown: [],
        examinerComment: "Question was scrapped due to discrepancies",
      });
    }
  }

  return Array.from(batchMap.values())
    .filter((b) => b.answerSheet.length > 0)
    .map((b) => {
      const totalEarned = b.answerSheet.reduce(
        (s, x) => s + Number(x.marksAwarded || 0),
        0
      );
      const totalPossible = b.answerSheet.reduce(
        (s, x) => s + Number(x.totalMarks || 0),
        0
      );
      return {
        ...b,
        totalEarned,
        totalPossible,
        percentage:
          totalPossible > 0
            ? Math.round((totalEarned / totalPossible) * 100)
            : 0,
        completedAtFormatted: b.createdAt
          ? new Date(b.createdAt).toLocaleString()
          : "",
      };
    });
}

export async function getQuestionById(id) {
  const res = await pool.query(
    `SELECT * FROM generated_questions WHERE id = $1`,
    [id]
  );
  const row = res.rows[0];
  if (!row) return null;
  let parsedScheme = [];
  try {
    parsedScheme = JSON.parse(row.mark_scheme_json || "[]");
  } catch {
    parsedScheme = [];
  }
  return {
    ...row,
    mark_scheme: parsedScheme,
  };
}

export async function getRecentQuestions(subjectCode, topicId, limit = 20) {
  const res = await pool.query(
    `SELECT question_text
     FROM generated_questions
     WHERE subject_code = $1 AND topic_id = $2
     ORDER BY created_at DESC, id DESC
     LIMIT $3`,
    [subjectCode, topicId, limit]
  );
  return res.rows.map((r) => r.question_text);
}

export async function getSavedUnansweredQuestion({
  subjectCode,
  topicId,
  difficulty,
  sessionId,
}) {
  const res = await pool.query(
    `SELECT g.*
     FROM generated_questions g
     WHERE g.subject_code = $1
       AND g.topic_id = $2
       AND g.difficulty = $3
       AND g.session_id = $4
       AND g.batch_id IS NULL
       AND g.skipped = FALSE
       AND NOT EXISTS (
         SELECT 1 FROM question_attempts qa WHERE qa.question_id = g.id
       )
     ORDER BY g.id DESC
     LIMIT 1`,
    [subjectCode, topicId, difficulty, sessionId]
  );
  return res.rows[0] || null;
}

export async function markQuestionSkipped({
  questionId,
  subjectCode,
  topicId,
  difficulty,
}) {
  if (questionId) {
    await pool.query(
      `UPDATE generated_questions SET skipped = TRUE WHERE id = $1`,
      [questionId]
    );
  } else {
    await pool.query(
      `UPDATE generated_questions
       SET skipped = TRUE
       WHERE subject_code = $1 AND topic_id = $2 AND difficulty = $3 AND skipped = FALSE`,
      [subjectCode, topicId, difficulty]
    );
  }
}

export async function recordAttempt({
  questionId,
  subjectCode,
  isCorrect,
  marksEarned,
  marksPossible,
  studentAnswer = "",
  studentWorking = "",
}) {
  await pool.query(
    `INSERT INTO question_attempts (
      question_id, subject_code, is_correct, marks_earned, marks_possible, student_answer, student_working
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      questionId,
      subjectCode,
      Boolean(isCorrect),
      Number(marksEarned) || 0,
      Number(marksPossible) || 0,
      studentAnswer,
      studentWorking,
    ]
  );

  await pool.query(
    `INSERT INTO subject_stats (subject_code, attempted, correct, marks_earned, marks_possible)
     VALUES ($1, 1, $2, $3, $4)
     ON CONFLICT (subject_code)
     DO UPDATE SET
       attempted = subject_stats.attempted + 1,
       correct = subject_stats.correct + EXCLUDED.correct,
       marks_earned = subject_stats.marks_earned + EXCLUDED.marks_earned,
       marks_possible = subject_stats.marks_possible + EXCLUDED.marks_possible`,
    [
      subjectCode,
      isCorrect ? 1 : 0,
      Number(marksEarned) || 0,
      Number(marksPossible) || 0,
    ]
  );

  return getAllStats();
}

export async function getAllStats() {
  const res = await pool.query(`SELECT * FROM subject_stats`);
  const map = {};
  for (const row of res.rows) {
    map[row.subject_code] = {
      attempted: Number(row.attempted || 0),
      correct: Number(row.correct || 0),
      marks_earned: Number(row.marks_earned || 0),
      marks_possible: Number(row.marks_possible || 0),
    };
  }
  return map;
}

export async function resetSubjectStats(subjectCode) {
  await pool.query(
    `DELETE FROM subject_stats WHERE subject_code = $1`,
    [subjectCode]
  );
  return getAllStats();
}

export async function getOrCreateActiveSession(subjectCode) {
  const existing = await pool.query(
    `SELECT * FROM study_sessions WHERE subject_code = $1 ORDER BY id DESC LIMIT 1`,
    [subjectCode]
  );
  if (existing.rows[0]) return existing.rows[0];
  return createNewSession(subjectCode);
}

export async function createNewSession(subjectCode, title = null) {
  const res = await pool.query(
    `INSERT INTO study_sessions (subject_code, title) VALUES ($1, $2) RETURNING *`,
    [subjectCode, title || `Session ${new Date().toLocaleDateString()}`]
  );
  return res.rows[0];
}

export async function getSessionsWithScores(subjectCode) {
  const res = await pool.query(
    `SELECT
       s.*,
       COALESCE(SUM(qa.marks_earned), 0)::int AS marks_earned,
       COALESCE(SUM(qa.marks_possible), 0)::int AS marks_possible
     FROM study_sessions s
     LEFT JOIN generated_questions g ON g.session_id = s.id
     LEFT JOIN question_attempts qa ON qa.question_id = g.id
     WHERE s.subject_code = $1
     GROUP BY s.id
     ORDER BY s.id DESC`,
    [subjectCode]
  );
  return res.rows;
}

export async function getSessionQuestions(sessionId) {
  const res = await pool.query(
    `SELECT * FROM generated_questions WHERE session_id = $1 ORDER BY id ASC`,
    [sessionId]
  );
  return res.rows;
}