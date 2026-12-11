import { createClient } from "@libsql/client";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const databaseUrl =
  process.env.TURSO_DATABASE_URL?.trim() ||
  `file:${path.join(__dirname, "igcse.db")}`;

const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || undefined;

const db = createClient({
  url: databaseUrl,
  ...(authToken ? { authToken } : {}),
});

let initialized = false;

async function ensureInitialized() {
  if (initialized) return;

  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS study_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_code TEXT NOT NULL,
        title TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS subject_stats (
        subject_code TEXT PRIMARY KEY,
        attempted INTEGER NOT NULL DEFAULT 0,
        correct INTEGER NOT NULL DEFAULT 0,
        marks_earned INTEGER NOT NULL DEFAULT 0,
        marks_possible INTEGER NOT NULL DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS question_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER,
        subject_code TEXT NOT NULL,
        topic_id TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        question_text TEXT NOT NULL,
        marks INTEGER NOT NULL,
        correct_answer TEXT NOT NULL,
        model_solution TEXT NOT NULL,
        mark_scheme TEXT NOT NULL,
        student_answer TEXT DEFAULT '',
        student_working TEXT DEFAULT '',
        is_correct INTEGER DEFAULT NULL,
        marks_earned INTEGER DEFAULT NULL,
        answered INTEGER NOT NULL DEFAULT 0,
        skipped INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS idx_history_lookup
       ON question_history (subject_code, topic_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_history_session
       ON question_history (session_id, created_at DESC)`,
      `INSERT OR IGNORE INTO subject_stats (subject_code, attempted, correct, marks_earned, marks_possible)
       VALUES ('0580', 0, 0, 0, 0), ('0625', 0, 0, 0, 0), ('0620', 0, 0, 0, 0), ('0606', 0, 0, 0, 0), ('0610', 0, 0, 0, 0)`,
    ],
    "write"
  );

  // Safe migration if question_history already existed without `skipped`
  try {
    await db.execute(
      "ALTER TABLE question_history ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0"
    );
  } catch {
    // Column already exists
  }

  initialized = true;
}

export async function getOrCreateActiveSession(subjectCode, title = null) {
  await ensureInitialized();
  const res = await db.execute({
    sql: `SELECT * FROM study_sessions
          WHERE subject_code = ?
          ORDER BY id DESC LIMIT 1`,
    args: [subjectCode],
  });

  if (res.rows[0]) return res.rows[0];
  return createNewSession(subjectCode, title);
}

export async function createNewSession(subjectCode, title = null) {
  await ensureInitialized();
  const countRes = await db.execute({
    sql: "SELECT COUNT(*) AS count FROM study_sessions WHERE subject_code = ?",
    args: [subjectCode],
  });
  const nextNum = Number(countRes.rows[0]?.count || 0) + 1;
  const sessionTitle = title?.trim() || `Session ${nextNum}`;

  const info = await db.execute({
    sql: "INSERT INTO study_sessions (subject_code, title) VALUES (?, ?)",
    args: [subjectCode, sessionTitle],
  });

  const created = await db.execute({
    sql: "SELECT * FROM study_sessions WHERE id = ?",
    args: [Number(info.lastInsertRowid)],
  });

  return created.rows[0];
}

export async function getSessionsWithScores(subjectCode) {
  await ensureInitialized();
  const res = await db.execute({
    sql: `SELECT
            s.id,
            s.subject_code,
            s.title,
            s.created_at,
            COUNT(q.id) AS total_generated,
            COALESCE(SUM(CASE WHEN q.answered = 1 THEN 1 ELSE 0 END), 0) AS attempted,
            COALESCE(SUM(CASE WHEN q.answered = 1 AND q.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct,
            COALESCE(SUM(CASE WHEN q.answered = 1 THEN COALESCE(q.marks_earned, 0) ELSE 0 END), 0) AS marks_earned,
            COALESCE(SUM(CASE WHEN q.answered = 1 THEN q.marks ELSE 0 END), 0) AS marks_possible
          FROM study_sessions s
          LEFT JOIN question_history q ON q.session_id = s.id
          WHERE s.subject_code = ?
          GROUP BY s.id, s.subject_code, s.title, s.created_at
          ORDER BY s.id DESC`,
    args: [subjectCode],
  });

  return res.rows.map((row) => ({
    ...row,
    total_generated: Number(row.total_generated || 0),
    attempted: Number(row.attempted || 0),
    correct: Number(row.correct || 0),
    marks_earned: Number(row.marks_earned || 0),
    marks_possible: Number(row.marks_possible || 0),
  }));
}

export async function getSessionQuestions(sessionId) {
  await ensureInitialized();
  const res = await db.execute({
    sql: `SELECT * FROM question_history
          WHERE session_id = ?
          ORDER BY id DESC`,
    args: [sessionId],
  });

  return res.rows.map((row) => ({
    ...row,
    mark_scheme: JSON.parse(row.mark_scheme || "[]"),
  }));
}

export async function getAllStats() {
  await ensureInitialized();
  const res = await db.execute("SELECT * FROM subject_stats");
  return res.rows.reduce((acc, row) => {
    acc[row.subject_code] = row;
    return acc;
  }, {});
}

export async function getRecentQuestions(subjectCode, topicId, limit = 25) {
  await ensureInitialized();
  const res = await db.execute({
    sql: `SELECT question_text FROM question_history
          WHERE subject_code = ? AND topic_id = ?
          ORDER BY created_at DESC LIMIT ?`,
    args: [subjectCode, topicId, limit],
  });
  return res.rows.map((r) => r.question_text);
}

export async function getSavedUnansweredQuestion({
  subjectCode,
  topicId,
  difficulty,
  sessionId = null,
}) {
  await ensureInitialized();
  const sql = sessionId
    ? `SELECT * FROM question_history
       WHERE subject_code = ? AND topic_id = ? AND difficulty = ? AND session_id = ?
         AND answered = 0 AND skipped = 0
       ORDER BY id DESC LIMIT 1`
    : `SELECT * FROM question_history
       WHERE subject_code = ? AND topic_id = ? AND difficulty = ?
         AND answered = 0 AND skipped = 0
       ORDER BY id DESC LIMIT 1`;

  const args = sessionId
    ? [subjectCode, topicId, difficulty, Number(sessionId)]
    : [subjectCode, topicId, difficulty];

  const res = await db.execute({ sql, args });
  return res.rows[0] || null;
}

export async function markQuestionSkipped({
  questionId = null,
  subjectCode,
  topicId,
  difficulty,
}) {
  await ensureInitialized();
  if (questionId) {
    await db.execute({
      sql: `UPDATE question_history
            SET skipped = 1
            WHERE id = ? AND answered = 0`,
      args: [Number(questionId)],
    });
    return;
  }

  await db.execute({
    sql: `UPDATE question_history
          SET skipped = 1
          WHERE subject_code = ? AND topic_id = ? AND difficulty = ? AND answered = 0`,
    args: [subjectCode, topicId, difficulty],
  });
}

export async function saveGeneratedQuestion({
  sessionId,
  subjectCode,
  topicId,
  difficulty,
  question,
  marks,
  correct_answer,
  model_solution,
  mark_scheme,
}) {
  await ensureInitialized();
  const info = await db.execute({
    sql: `INSERT INTO question_history
          (session_id, subject_code, topic_id, difficulty, question_text, marks, correct_answer, model_solution, mark_scheme)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      sessionId,
      subjectCode,
      topicId,
      difficulty,
      question,
      marks,
      correct_answer,
      model_solution,
      JSON.stringify(mark_scheme),
    ],
  });
  return Number(info.lastInsertRowid);
}

export async function getQuestionById(id) {
  await ensureInitialized();
  const res = await db.execute({
    sql: "SELECT * FROM question_history WHERE id = ?",
    args: [id],
  });
  const row = res.rows[0];
  if (!row) return null;
  return {
    ...row,
    mark_scheme:
      JSON.stringify(row.mark_scheme || "[]") === '""'
        ? []
        : JSON.parse(row.mark_scheme || "[]"),
  };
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
  await ensureInitialized();
  const qRes = await db.execute({
    sql: "SELECT answered FROM question_history WHERE id = ?",
    args: [questionId],
  });
  const q = qRes.rows[0];

  if (q && Number(q.answered) === 1) {
    await db.execute({
      sql: `UPDATE question_history
            SET student_answer = CASE WHEN ? != '' THEN ? ELSE student_answer END,
                student_working = CASE WHEN ? != '' THEN ? ELSE student_working END
            WHERE id = ?`,
      args: [
        studentAnswer,
        studentAnswer,
        studentWorking,
        studentWorking,
        questionId,
      ],
    });
    return getAllStats();
  }

  const tx = await db.transaction("write");
  try {
    await tx.execute({
      sql: `UPDATE question_history
            SET answered = 1,
                skipped = 0,
                is_correct = ?,
                marks_earned = ?,
                student_answer = ?,
                student_working = ?
            WHERE id = ?`,
      args: [
        isCorrect ? 1 : 0,
        marksEarned,
        studentAnswer,
        studentWorking,
        questionId,
      ],
    });

    await tx.execute({
      sql: `UPDATE subject_stats
            SET attempted = attempted + 1,
                correct = correct + ?,
                marks_earned = marks_earned + ?,
                marks_possible = marks_possible + ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE subject_code = ?`,
      args: [isCorrect ? 1 : 0, marksEarned, marksPossible, subjectCode],
    });

    await tx.commit();
  } catch (err) {
    await tx.rollback();
    throw err;
  }

  return getAllStats();
}

export async function resetSubjectStats(subjectCode) {
  await ensureInitialized();
  await db.execute({
    sql: `UPDATE subject_stats
          SET attempted = 0, correct = 0, marks_earned = 0, marks_possible = 0, updated_at = CURRENT_TIMESTAMP
          WHERE subject_code = ?`,
    args: [subjectCode],
  });
  return getAllStats();
}
