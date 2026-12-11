import { DatabaseSync } from "node:sqlite";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new DatabaseSync(path.join(__dirname, "igcse.db"));

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS subject_stats (
    subject_code TEXT PRIMARY KEY,
    attempted INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    marks_earned INTEGER NOT NULL DEFAULT 0,
    marks_possible INTEGER NOT NULL DEFAULT 0,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS question_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_code TEXT NOT NULL,
    topic_id TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    question_text TEXT NOT NULL,
    marks INTEGER NOT NULL,
    correct_answer TEXT NOT NULL,
    model_solution TEXT NOT NULL,
    mark_scheme TEXT NOT NULL,
    answered INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_history_lookup
  ON question_history (subject_code, topic_id, created_at DESC);
`);

const seedStat = db.prepare(`
  INSERT OR IGNORE INTO subject_stats (subject_code, attempted, correct, marks_earned, marks_possible)
  VALUES (?, 0, 0, 0, 0)
`);
["0580", "0625", "0620"].forEach((code) => seedStat.run(code));

export function getAllStats() {
  const rows = db.prepare("SELECT * FROM subject_stats").all();
  return rows.reduce((acc, row) => {
    acc[row.subject_code] = row;
    return acc;
  }, {});
}

export function getRecentQuestions(subjectCode, topicId, limit = 25) {
  return db
    .prepare(
      `SELECT question_text FROM question_history
       WHERE subject_code = ? AND topic_id = ?
       ORDER BY created_at DESC LIMIT ?`
    )
    .all(subjectCode, topicId, limit)
    .map((r) => r.question_text);
}

export function saveGeneratedQuestion({
  subjectCode,
  topicId,
  difficulty,
  question,
  marks,
  correct_answer,
  model_solution,
  mark_scheme,
}) {
  const stmt = db.prepare(`
    INSERT INTO question_history
    (subject_code, topic_id, difficulty, question_text, marks, correct_answer, model_solution, mark_scheme)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    subjectCode,
    topicId,
    difficulty,
    question,
    marks,
    correct_answer,
    model_solution,
    JSON.stringify(mark_scheme)
  );
  return Number(info.lastInsertRowid);
}

export function getQuestionById(id) {
  const row = db.prepare("SELECT * FROM question_history WHERE id = ?").get(id);
  if (!row) return null;
  return {
    ...row,
    mark_scheme: JSON.parse(row.mark_scheme),
  };
}

export function recordAttempt({ questionId, subjectCode, isCorrect, marksEarned, marksPossible }) {
  const q = db.prepare("SELECT answered FROM question_history WHERE id = ?").get(questionId);
  if (q && q.answered === 1) {
    return getAllStats();
  }

  db.exec("BEGIN");
  try {
    db.prepare("UPDATE question_history SET answered = 1 WHERE id = ?").run(questionId);
    db.prepare(`
      UPDATE subject_stats
      SET attempted = attempted + 1,
          correct = correct + ?,
          marks_earned = marks_earned + ?,
          marks_possible = marks_possible + ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE subject_code = ?
    `).run(isCorrect ? 1 : 0, marksEarned, marksPossible, subjectCode);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getAllStats();
}

export function resetSubjectStats(subjectCode) {
  db.prepare(`
    UPDATE subject_stats
    SET attempted = 0, correct = 0, marks_earned = 0, marks_possible = 0, updated_at = CURRENT_TIMESTAMP
    WHERE subject_code = ?
  `).run(subjectCode);
  return getAllStats();
}
