import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, Navigate } from "react-router-dom";
import {
  ArrowLeft,
  BookmarkCheck,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Trash2,
  RefreshCw,
  Loader2,
} from "lucide-react";
import { getSubjectBySlug } from "../syllabus";
import MathText from "../components/MathText";

const STORAGE_PREFIX = "igcse_saved_papers_v1_";

export function getSavedPapers(subjectCode) {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${subjectCode}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCompletedPaper(subjectCode, paperRecord) {
  if (!subjectCode || !paperRecord) return;
  const existing = getSavedPapers(subjectCode);
  const filtered = existing.filter((p) => p.id !== paperRecord.id);
  const next = [paperRecord, ...filtered].slice(0, 50);
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${subjectCode}`, JSON.stringify(next));
  } catch (err) {
    console.warn("Could not save paper to localStorage:", err);
  }
}

export function deleteSavedPaper(subjectCode, paperId) {
  const existing = getSavedPapers(subjectCode);
  const next = existing.filter((p) => p.id !== paperId);
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${subjectCode}`, JSON.stringify(next));
  } catch (err) {
    console.warn("Could not delete saved paper:", err);
  }
  return next;
}

function normalizeAnswerSheetItems(paper, fallbackSubjectCode) {
  const rawSheet = Array.isArray(paper?.answerSheet) ? paper.answerSheet : [];
  const questions = Array.isArray(paper?.questions) ? paper.questions : [];

  const sourceList =
    rawSheet.length > 0
      ? rawSheet
      : questions.map((q, idx) => ({
          questionId: q.id ?? null,
          questionNumber: q.questionNumber ?? idx + 1,
          question: q.question ?? q.question_text ?? "",
          studentAnswer: "",
          studentWorking: "",
          verifiedAnswer: q.correct_answer ?? q.verifiedAnswer ?? "",
          verifiedSolution: q.model_solution ?? q.verifiedSolution ?? "",
          marksAwarded: 0,
          totalMarks: Number(q.marks) > 0 ? Number(q.marks) : 2,
          isFullyCorrect: false,
          scrapped: Boolean(q.scrapped),
        }));

  return sourceList.map((item, idx) => {
    const qNum = Number(item.questionNumber) || idx + 1;
    const matchedQ =
      questions.find(
        (q) =>
          (item.questionId != null && q.id === item.questionId) ||
          Number(q.questionNumber) === qNum
      ) || questions[idx] || {};

    const totalMarks =
      Number(item.totalMarks) > 0
        ? Number(item.totalMarks)
        : Number(matchedQ.marks) > 0
        ? Number(matchedQ.marks)
        : 2;

    return {
      ...item,
      subjectCode: item.subjectCode || paper?.subjectCode || fallbackSubjectCode,
      batchId: item.batchId || paper?.batchId || paper?.id || null,
      questionId: item.questionId ?? matchedQ.id ?? null,
      questionNumber: qNum,
      question:
        item.question ||
        item.question_text ||
        matchedQ.question ||
        matchedQ.question_text ||
        "",
      studentAnswer: item.studentAnswer ?? item.student_answer ?? "",
      studentWorking: item.studentWorking ?? item.student_working ?? "",
      verifiedAnswer:
        item.verifiedAnswer ??
        item.verified_answer ??
        matchedQ.correct_answer ??
        "",
      verifiedSolution:
        item.verifiedSolution ??
        item.verified_solution ??
        matchedQ.model_solution ??
        "",
      marksAwarded: Number(item.marksAwarded ?? item.marks_awarded ?? 0),
      totalMarks,
      isFullyCorrect: Boolean(item.isFullyCorrect ?? item.is_fully_correct),
      scrapped:
        Boolean(item.scrapped) ||
        (item.question || matchedQ.question || "") ===
          "Question was scrapped due to discrepancies",
    };
  });
}

export default function SavedPapersPage() {
  const { subjectSlug } = useParams();
  const navigate = useNavigate();
  const subject = getSubjectBySlug(subjectSlug);

  const [papers, setPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [recheckingMap, setRecheckingMap] = useState({});
  const [recheckResults, setRecheckResults] = useState({});
  const [recheckErrors, setRecheckErrors] = useState({});

  const loadPapers = useCallback(async () => {
    if (!subject) return;
    setLoading(true);
    const localList = getSavedPapers(subject.code);
    setPapers(localList);
    if (localList.length > 0) {
      setExpandedId((prev) => prev || localList[0].id);
    }

    try {
      const res = await fetch(
        `/api/exam/saved-papers?subjectCode=${encodeURIComponent(subject.code)}`
      );
      if (res.ok) {
        const data = await res.json();
        const dbPapers = Array.isArray(data.papers) ? data.papers : [];
        const mergedMap = new Map();
        for (const p of [...localList, ...dbPapers]) {
          const key = p.batchId || p.id;
          if (!mergedMap.has(key)) {
            mergedMap.set(key, p);
          } else {
            const existing = mergedMap.get(key);
            mergedMap.set(key, {
              ...existing,
              ...p,
              answerSheet:
                Array.isArray(p.answerSheet) && p.answerSheet.length > 0
                  ? p.answerSheet
                  : existing.answerSheet,
            });
          }
        }
        const merged = Array.from(mergedMap.values());
        setPapers(merged);
        if (merged.length > 0) {
          setExpandedId((prev) => prev || merged[0].id);
        }
      }
    } catch (err) {
      console.warn("Could not fetch server saved papers:", err);
    } finally {
      setLoading(false);
    }
  }, [subject]);

  useEffect(() => {
    loadPapers();
  }, [loadPapers]);

  if (!subject) {
    return <Navigate to="/" replace />;
  }

  const handleDelete = (e, paperId) => {
    e.stopPropagation();
    const updated = deleteSavedPaper(subject.code, paperId);
    setPapers(updated);
    if (expandedId === paperId) {
      setExpandedId(updated[0]?.id || null);
    }
  };

  const handleRecheckQuestion = async (paper, item, idx) => {
    const qNum = Number(item.questionNumber) || idx + 1;
    const itemKey = `${paper.id}_${item.questionId ?? `q${qNum}_${idx}`}`;

    setRecheckingMap((prev) => ({ ...prev, [itemKey]: true }));
    setRecheckErrors((prev) => ({ ...prev, [itemKey]: "" }));

    try {
      const res = await fetch("/api/exam/recheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectCode: paper.subjectCode || subject.code,
          items: [
            {
              batchId: item.batchId || paper.batchId || paper.id || null,
              questionId: item.questionId ?? null,
              questionNumber: qNum,
              question: item.question,
              totalMarks: item.totalMarks,
              verifiedAnswer: item.verifiedAnswer,
              verifiedSolution: item.verifiedSolution,
              studentAnswer: item.studentAnswer || "",
            },
          ],
        }),
      });

      const rawText = await res.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(rawText.trim() || `Recheck failed (HTTP ${res.status})`);
      }
      if (!res.ok) {
        throw new Error(data.error || `Recheck failed (HTTP ${res.status})`);
      }

      const matched =
        (Array.isArray(data.results) &&
          data.results.find(
            (r) =>
              (item.questionId != null &&
                Number(r.questionId) === Number(item.questionId)) ||
              Number(r.questionNumber) === qNum
          )) ||
        data.results?.[0];

      if (matched) {
        setRecheckResults((prev) => ({ ...prev, [itemKey]: matched }));
      }
    } catch (err) {
      setRecheckErrors((prev) => ({
        ...prev,
        [itemKey]: err.message || "Failed to recheck question.",
      }));
    } finally {
      setRecheckingMap((prev) => ({ ...prev, [itemKey]: false }));
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/${subject.slug}/batch`)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Batch Exam
        </button>

        <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3.5 py-2 rounded-xl">
          <BookmarkCheck className="w-4 h-4" />
          {subject.name} ({subject.code}) — Saved Papers
        </div>
      </div>

      {loading && papers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          Loading saved papers...
        </div>
      ) : papers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
          <p className="text-sm font-bold text-slate-800">
            No saved papers yet for {subject.name}.
          </p>
          <p className="text-xs text-slate-500">
            Complete a batch exam and click &ldquo;End Paper&rdquo; to save it
            here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {papers.map((paper, pIdx) => {
            const isExpanded = expandedId === paper.id;
            const normalizedSheet = normalizeAnswerSheetItems(
              paper,
              subject.code
            );
            const totalEarned =
              paper.totalEarned ??
              normalizedSheet.reduce(
                (s, x) => s + Number(x.marksAwarded || 0),
                0
              );
            const totalPossible =
              paper.totalPossible ??
              normalizedSheet.reduce(
                (s, x) => s + Number(x.totalMarks || 0),
                0
              );
            const percentage =
              paper.percentage ??
              (totalPossible > 0
                ? Math.round((totalEarned / totalPossible) * 100)
                : 0);

            return (
              <div
                key={paper.id || pIdx}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setExpandedId(isExpanded ? null : paper.id)
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setExpandedId(isExpanded ? null : paper.id);
                    }
                  }}
                  className="px-5 py-4 bg-slate-50 hover:bg-slate-100/70 transition-colors cursor-pointer flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                      #{papers.length - pIdx}
                    </span>
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {paper.topicName || "Mixed Questions"} •{" "}
                        {normalizedSheet.length}{" "}
                        {normalizedSheet.length === 1
                          ? "Question"
                          : "Questions"}
                      </div>
                      <div className="text-xs text-slate-500">
                        {paper.completedAtFormatted || ""} • Difficulty:{" "}
                        <span className="capitalize">
                          {paper.difficulty || "mixed"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-indigo-100 text-indigo-900">
                      {totalEarned} / {totalPossible} ({percentage}%)
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, paper.id)}
                      title="Delete saved paper"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-5 sm:p-6 space-y-6 border-t border-slate-200">
                    {normalizedSheet.map((item, idx) => {
                      const qNum = Number(item.questionNumber) || idx + 1;
                      const itemKey = `${paper.id}_${
                        item.questionId ?? `q${qNum}_${idx}`
                      }`;
                      const isRechecking = Boolean(recheckingMap[itemKey]);
                      const recheckInfo = recheckResults[itemKey];
                      const recheckErr = recheckErrors[itemKey];

                      return (
                        <div
                          key={itemKey}
                          className="rounded-2xl border border-slate-200 overflow-hidden"
                        >
                          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                              {item.scrapped ? (
                                <AlertTriangle className="w-5 h-5 text-amber-600" />
                              ) : item.isFullyCorrect ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                              ) : (
                                <XCircle className="w-5 h-5 text-rose-600" />
                              )}
                              <span>Question {qNum}</span>
                            </div>

                            <div className="flex items-center gap-2">
                              {!item.scrapped && (
                                <button
                                  type="button"
                                  disabled={isRechecking}
                                  onClick={() =>
                                    handleRecheckQuestion(paper, item, idx)
                                  }
                                  className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition-colors"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${
                                      isRechecking ? "animate-spin" : ""
                                    }`}
                                  />
                                  {isRechecking ? "Rechecking..." : "Recheck"}
                                </button>
                              )}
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
                          </div>

                          <div className="p-4 sm:p-5 space-y-4">
                            {item.scrapped ? (
                              <div className="rounded-xl p-4 bg-amber-50 border border-amber-300 text-amber-950 text-sm font-bold">
                                Question was scrapped due to discrepancies
                              </div>
                            ) : (
                              <>
                                <div className="text-sm sm:text-base text-slate-900">
                                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                    Question
                                  </span>
                                  <MathText text={item.question} />
                                  <span className="ml-2 font-bold text-slate-600">
                                    [{item.totalMarks}]
                                  </span>
                                </div>

                                {recheckErr && (
                                  <div className="rounded-xl p-3 border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold">
                                    {recheckErr}
                                  </div>
                                )}

                                {recheckInfo && (
                                  <div
                                    className={`rounded-xl p-3.5 border text-xs space-y-1.5 ${
                                      recheckInfo.matchesCurrent
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                        : "bg-amber-50 border-amber-300 text-amber-950"
                                    }`}
                                  >
                                    <div className="font-bold">
                                      {recheckInfo.matchesCurrent
                                        ? "Recheck Passed: Answer matches current verified answer."
                                        : "Recheck Flagged Discrepancy: Answer differs from current verified answer."}
                                    </div>
                                    {!recheckInfo.matchesCurrent &&
                                      recheckInfo.discrepancyReason && (
                                        <div>
                                          <span className="font-semibold">
                                            Issue found:{" "}
                                          </span>
                                          <MathText
                                            text={recheckInfo.discrepancyReason}
                                          />
                                        </div>
                                      )}
                                    {!recheckInfo.matchesCurrent && (
                                      <div className="pt-1 border-t border-amber-200/80 space-y-1">
                                        <div>
                                          <span className="font-bold">
                                            Rechecked Answer:{" "}
                                          </span>
                                          <MathText
                                            text={recheckInfo.recheckedAnswer}
                                          />
                                        </div>
                                        <div>
                                          <span className="font-bold">
                                            Rechecked Solution:{" "}
                                          </span>
                                          <MathText
                                            text={recheckInfo.recheckedSolution}
                                          />
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {item.crossCheck && (
                                  <div
                                    className={`rounded-xl p-3 border text-xs flex items-start gap-2.5 ${
                                      item.crossCheck.consistent !== false
                                        ? "bg-emerald-50/60 border-emerald-200 text-emerald-900"
                                        : "bg-amber-50 border-amber-300 text-amber-950"
                                    }`}
                                  >
                                    {item.crossCheck.consistent !== false ? (
                                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                    ) : (
                                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                    )}
                                    <div>
                                      <span className="font-bold">
                                        Cross-Check:{" "}
                                      </span>
                                      <MathText
                                        text={
                                          item.crossCheck.note ||
                                          "Verified consistent with question"
                                        }
                                      />
                                    </div>
                                  </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                      Your Answer
                                    </div>
                                    <div className="text-slate-900 font-medium whitespace-pre-line">
                                      {item.studentAnswer ||
                                        "(No final answer entered)"}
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
                              </>
                            )}
                          </div>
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
