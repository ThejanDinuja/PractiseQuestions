import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, Navigate } from "react-router-dom";
import {
  ArrowLeft,
  BookmarkCheck,
  Trash2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  Award,
} from "lucide-react";
import { getSubjectBySlug } from "../syllabus";
import MathText from "../components/MathText";

export const SAVED_PAPERS_STORAGE_KEY = "igcse_saved_exam_papers_v1";

export function loadSavedPapersForSubject(subjectCode) {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_PAPERS_STORAGE_KEY) || "{}");
    return Array.isArray(raw[subjectCode]) ? raw[subjectCode] : [];
  } catch {
    return [];
  }
}

export function saveCompletedPaper(subjectCode, paperRecord) {
  if (!subjectCode || !paperRecord) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_PAPERS_STORAGE_KEY) || "{}");
    const existing = Array.isArray(raw[subjectCode]) ? raw[subjectCode] : [];
    const deduped = existing.filter((item) => item.id !== paperRecord.id);
    const updated = [paperRecord, ...deduped].slice(0, 50);
    raw[subjectCode] = updated;
    localStorage.setItem(SAVED_PAPERS_STORAGE_KEY, JSON.stringify(raw));
    return updated;
  } catch (err) {
    console.error("Failed to save completed exam paper:", err);
    return [];
  }
}

// Resolve the display text for one answer-sheet item, checking every place
// the question text could plausibly live: the item itself (new/fixed server
// responses), the paper's parallel `questions` array matched by id or
// question number (not just array position, since order isn't guaranteed to
// line up), and only falling back to the placeholder if none of those have it.
function resolveQuestionText(item, paper, itemIdx) {
  const qNum = item.questionNumber || itemIdx + 1;

  const matchedQuestionObj =
    (Array.isArray(paper.questions) &&
      paper.questions.find(
        (q) =>
          (item.questionId != null && q.id === item.questionId) ||
          (q.questionNumber != null && q.questionNumber === qNum)
      )) ||
    paper.questions?.[itemIdx];

  return (
    item.question ||
    item.question_text ||
    matchedQuestionObj?.question ||
    matchedQuestionObj?.question_text ||
    "(Question text unavailable)"
  );
}

export default function SavedPapersPage() {
  const { subjectSlug } = useParams();
  const navigate = useNavigate();
  const subject = getSubjectBySlug(subjectSlug);

  const [papers, setPapers] = useState([]);
  const [expandedPaperId, setExpandedPaperId] = useState(null);

  const refreshPapers = useCallback(() => {
    if (!subject) return;
    const loaded = loadSavedPapersForSubject(subject.code);
    setPapers(loaded);
    if (loaded.length > 0) {
      setExpandedPaperId((prev) => prev || loaded[0].id);
    }
  }, [subject]);

  useEffect(() => {
    refreshPapers();
  }, [refreshPapers]);

  if (!subject) {
    return <Navigate to="/" replace />;
  }

  const handleDeletePaper = (paperId) => {
    try {
      const raw = JSON.parse(
        localStorage.getItem(SAVED_PAPERS_STORAGE_KEY) || "{}"
      );
      const nextList = (
        Array.isArray(raw[subject.code]) ? raw[subject.code] : []
      ).filter((p) => p.id !== paperId);
      raw[subject.code] = nextList;
      localStorage.setItem(SAVED_PAPERS_STORAGE_KEY, JSON.stringify(raw));
      setPapers(nextList);
      if (expandedPaperId === paperId) {
        setExpandedPaperId(nextList[0]?.id || null);
      }
    } catch (err) {
      console.error("Failed to delete paper:", err);
    }
  };

  const handleClearAll = () => {
    try {
      const raw = JSON.parse(
        localStorage.getItem(SAVED_PAPERS_STORAGE_KEY) || "{}"
      );
      raw[subject.code] = [];
      localStorage.setItem(SAVED_PAPERS_STORAGE_KEY, JSON.stringify(raw));
      setPapers([]);
      setExpandedPaperId(null);
    } catch (err) {
      console.error("Failed to clear saved papers:", err);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/${subject.slug}`)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {subject.name}
        </button>

        {papers.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold hover:bg-rose-100 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Saved Papers
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-600 mb-1">
            <BookmarkCheck className="w-4 h-4" />
            Completed Exam Archive
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Saved {subject.name} ({subject.code}) Papers
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Every completed batch paper is saved here with all questions, your
            attempts, cross-checks, and full answers.
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-2.5 text-center shrink-0">
          <div className="text-lg font-extrabold text-slate-900">
            {papers.length}
          </div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">
            Saved Sets
          </div>
        </div>
      </div>

      {papers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3 shadow-sm">
          <Award className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-base font-bold text-slate-800">
            No saved exam papers yet
          </div>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Start a Batch Exam Paper in {subject.name} and click{" "}
            <span className="font-semibold text-slate-700">End Paper</span> when
            finished—your full question and answer set will be saved here.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/${subject.slug}/batch`)}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition-colors"
          >
            Start Batch Exam Paper
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {papers.map((paper, idx) => {
            const isOpen = expandedPaperId === paper.id;
            const sheetItems = Array.isArray(paper.answerSheet)
              ? paper.answerSheet
              : [];

            return (
              <div
                key={paper.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedPaperId(isOpen ? null : paper.id)
                    }
                    className="flex items-center gap-3 text-left flex-1 min-w-[220px]"
                  >
                    <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                      #{papers.length - idx}
                    </span>
                    <div>
                      <div className="text-sm sm:text-base font-bold text-slate-900">
                        {paper.topicName || "Mixed Questions"} •{" "}
                        {sheetItems.length} Questions
                      </div>
                      <div className="text-xs text-slate-500">
                        {paper.completedAtFormatted} • Difficulty:{" "}
                        <span className="capitalize font-semibold text-slate-700">
                          {paper.difficulty || "mixed"}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-3">
                    <span className="text-xs sm:text-sm font-extrabold px-3 py-1 rounded-full bg-indigo-100 text-indigo-800">
                      {paper.totalEarned} / {paper.totalPossible} (
                      {paper.percentage}%)
                    </span>

                    <button
                      type="button"
                      onClick={() => handleDeletePaper(paper.id)}
                      title="Delete this saved paper"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPaperId(isOpen ? null : paper.id)
                      }
                      className="p-2 rounded-lg text-slate-600 hover:bg-slate-200/70 transition-colors"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="p-5 sm:p-6 space-y-6">
                    {sheetItems.map((item, itemIdx) => {
                      const questionText = resolveQuestionText(
                        item,
                        paper,
                        itemIdx
                      );

                      return (
                        <div
                          key={item.questionId ?? itemIdx}
                          className="rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 bg-white"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                              {item.isFullyCorrect ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                              ) : (
                                <XCircle className="w-5 h-5 text-rose-600" />
                              )}
                              <span>
                                Question {item.questionNumber || itemIdx + 1}
                              </span>
                            </div>
                            <span
                              className={`text-xs font-extrabold px-3 py-1 rounded-full ${
                                item.isFullyCorrect
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-900"
                              }`}
                            >
                              {item.marksAwarded} / {item.totalMarks} Marks
                            </span>
                          </div>

                          <div className="rounded-xl bg-slate-50/90 border border-slate-200/90 p-4 space-y-1">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              Question
                            </div>
                            <div className="text-sm sm:text-base text-slate-900 font-medium">
                              <MathText text={questionText} />
                              <span className="ml-2 font-bold text-slate-600">
                                [{item.totalMarks}]
                              </span>
                            </div>
                          </div>

                          <div
                            className={`rounded-xl p-3 border text-xs flex items-start gap-2 ${
                              item.crossCheck?.consistent !== false
                                ? "bg-emerald-50/60 border-emerald-200 text-emerald-900"
                                : "bg-amber-50 border-amber-300 text-amber-950"
                            }`}
                          >
                            {item.crossCheck?.consistent !== false ? (
                              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            )}
                            <div>
                              <span className="font-bold">Cross-Check: </span>
                              <MathText
                                text={
                                  item.crossCheck?.note ||
                                  "Verified consistent with question"
                                }
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                Your Answer
                              </div>
                              <div className="text-slate-900 font-medium whitespace-pre-line">
                                {item.studentAnswer || "(No final answer entered)"}
                              </div>
                              {item.studentWorking && (
                                <div className="pt-2 mt-2 border-t border-slate-200/80 text-xs text-slate-600 whitespace-pre-line font-mono">
                                  {item.studentWorking}
                                </div>
                              )}
                            </div>

                            <div className="rounded-xl bg-indigo-50/50 border border-indigo-200/80 p-3.5 space-y-1.5">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                                Answer & Model Solution
                              </div>
                              <div className="font-bold text-slate-900">
                                <MathText text={item.verifiedAnswer} />
                              </div>
                              <div className="text-xs text-slate-700 pt-1">
                                <MathText text={item.verifiedSolution} />
                              </div>
                            </div>
                          </div>

                          {Array.isArray(item.markBreakdown) &&
                            item.markBreakdown.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                  Mark-by-Mark Breakdown
                                </div>
                                <div className="space-y-1.5">
                                  {item.markBreakdown.map((m, mIdx) => (
                                    <div
                                      key={mIdx}
                                      className={`p-2.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                                        m.earned
                                          ? "bg-emerald-50/50 border-emerald-200"
                                          : "bg-rose-50/50 border-rose-200"
                                      }`}
                                    >
                                      <span
                                        className={`font-extrabold px-2 py-0.5 rounded-md shrink-0 ${
                                          m.earned
                                            ? "bg-emerald-600 text-white"
                                            : "bg-rose-600 text-white"
                                        }`}
                                      >
                                        {m.code} {m.earned ? "✓" : "✗"}
                                      </span>
                                      <div className="space-y-0.5">
                                        <div className="font-semibold text-slate-900">
                                          <MathText text={m.criterion} />
                                        </div>
                                        <div className="text-xs text-slate-600">
                                          <MathText text={m.comment} />
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}