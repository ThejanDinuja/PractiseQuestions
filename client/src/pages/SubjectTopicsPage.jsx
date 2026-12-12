import React, { useState } from "react";
import { Link, useParams, useNavigate, Navigate } from "react-router-dom";
import {
  BookOpen,
  ArrowRight,
  RotateCcw,
  ArrowLeft,
  Shuffle,
  User,
  Layers,
  FileSpreadsheet,
  BookmarkCheck,
} from "lucide-react";
import { getSubjectBySlug } from "../syllabus";

const DIFFICULTIES = [
  { id: "mixed", label: "Mixed" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
];

export default function SubjectTopicsPage({
  difficulty,
  onSelectDifficulty,
  stats,
  onResetStats,
}) {
  const { subjectSlug } = useParams();
  const navigate = useNavigate();
  const subject = getSubjectBySlug(subjectSlug);

  const [mode, setMode] = useState("individual"); // "individual" | "batch"
  const [batchCount, setBatchCount] = useState(5);
  const [batchTopicId, setBatchTopicId] = useState("mixed-questions");

  if (!subject) {
    return <Navigate to="/" replace />;
  }

  const currentStats = stats[subject.code] || {
    attempted: 0,
    correct: 0,
    marks_earned: 0,
    marks_possible: 0,
  };

  const accuracy =
    currentStats.marks_possible > 0
      ? Math.round(
          (currentStats.marks_earned / currentStats.marks_possible) * 100
        )
      : 0;

  const handleStartBatchPaper = (e) => {
    e.preventDefault();
    const clampedCount = Math.min(20, Math.max(1, Number(batchCount) || 5));
    navigate(`/${subject.slug}/batch`, {
      state: {
        count: clampedCount,
        topicId: batchTopicId,
        difficulty,
      },
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            All Subjects
          </Link>

          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setMode("individual")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                mode === "individual"
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Individual
            </button>
            <button
              type="button"
              onClick={() => setMode("batch")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                mode === "batch"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Batch Exam
            </button>
          </div>

          <Link
            to={`/${subject.slug}/saved-papers`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-indigo-700 border border-slate-200 hover:border-indigo-300 text-xs font-bold transition-colors"
          >
            <BookmarkCheck className="w-3.5 h-3.5" />
            Saved Papers
          </Link>
        </div>

        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
          <span className="text-xs font-medium text-slate-500 px-2">
            Difficulty:
          </span>
          {DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onSelectDifficulty(d.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                difficulty === d.id
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 mb-1">
            <BookOpen className="w-4 h-4" />
            Cambridge IGCSE • {subject.tier}
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            {subject.name} ({subject.code}) —{" "}
            {mode === "batch" ? "Batch Exam Paper" : "Individual Practice"}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {mode === "batch"
              ? "Generate 1–20 questions at once like an exam paper. Answers stay hidden until you end the paper, then save automatically."
              : "Select a topic below to open its practice page."}
          </p>
        </div>

        <div className="flex items-center gap-4 bg-slate-50 px-4 py-3 rounded-xl border border-slate-200/80">
          <div className="text-center">
            <div className="text-lg font-bold text-slate-900">
              {currentStats.attempted}
            </div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Attempted
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div className="text-center">
            <div className="text-lg font-bold text-emerald-600">
              {currentStats.correct}
            </div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Full Marks
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div className="text-center">
            <div className="text-lg font-bold text-indigo-600">
              {currentStats.marks_earned}/{currentStats.marks_possible}
            </div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Marks ({accuracy}%)
            </div>
          </div>
          {currentStats.attempted > 0 && (
            <button
              type="button"
              onClick={() => onResetStats(subject.code)}
              title="Reset score for this subject"
              className="ml-1 p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-white transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {mode === "batch" ? (
        <form
          onSubmit={handleStartBatchPaper}
          className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6 max-w-2xl"
        >
          <div className="flex items-center gap-2.5 text-indigo-700 font-bold text-base">
            <FileSpreadsheet className="w-5 h-5" />
            Configure Batch Exam Paper
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="batch-question-count"
                className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
              >
                Number of Questions (1–20)
              </label>
              <input
                id="batch-question-count"
                type="number"
                min={1}
                max={20}
                value={batchCount}
                onChange={(e) =>
                  setBatchCount(
                    Math.min(20, Math.max(1, Number(e.target.value) || 1))
                  )
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Generated in one batch; answers are locked until you click End
                Paper.
              </p>
            </div>

            <div>
              <label
                htmlFor="batch-topic-select"
                className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
              >
                Topic Coverage
              </label>
              <select
                id="batch-topic-select"
                value={batchTopicId}
                onChange={(e) => setBatchTopicId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-900 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none"
              >
                <option value="mixed-questions">
                  Mixed Questions (All {subject.name} Topics)
                </option>
                {subject.topics.map((t, idx) => (
                  <option key={t.id} value={t.id}>
                    {String(idx + 1).padStart(2, "0")} — {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-600 space-y-1">
            <div className="font-bold text-slate-800">Exam Paper Rules:</div>
            <p>
              • You will see all {batchCount}{" "}
              {batchCount === 1 ? "question" : "questions"} with answer and
              working boxes.
            </p>
            <p>
              • Answers and mark schemes stay hidden until you click{" "}
              <span className="font-semibold text-slate-900">End Paper</span>.
            </p>
            <p>
              • Ending the paper cross-checks every answer, shows the full
              mark-by-mark breakdown, and saves the paper to{" "}
              <span className="font-semibold text-slate-900">Saved Papers</span>.
            </p>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition-colors shadow-sm"
          >
            Start Batch Paper ({batchCount}{" "}
            {batchCount === 1 ? "Question" : "Questions"})
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {subject.topics.map((topic, index) => (
              <Link
                key={topic.id}
                to={`/${subject.slug}/${topic.id}`}
                className="group text-left bg-white rounded-2xl border border-slate-200 p-5 hover:border-indigo-400 hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-400">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                    {topic.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    {topic.description}
                  </p>
                </div>
              </Link>
            ))}
          </div>

          <Link
            to={`/${subject.slug}/mixed-questions`}
            className="group block bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-2xl border border-slate-800 p-5 sm:p-6 hover:border-indigo-400 hover:shadow-md transition-all"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-300">
                  <Shuffle className="w-4 h-4" />
                  All {subject.name} Topics
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-indigo-200 transition-colors">
                  Mixed Questions
                </h3>
                <p className="text-xs sm:text-sm text-slate-300">
                  Random Extended questions drawn from any topic across{" "}
                  {subject.name} ({subject.code}).
                </p>
              </div>
              <ArrowRight className="w-5 h-5 text-indigo-300 group-hover:translate-x-1 transition-transform shrink-0" />
            </div>
          </Link>
        </div>
      )}
    </div>
  );
}
