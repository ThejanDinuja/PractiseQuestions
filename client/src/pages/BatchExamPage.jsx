import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useLocation, useNavigate, Navigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  Loader2,
  AlertCircle,
  FlagOff,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  Award,
  RotateCcw,
  Square,
  BookmarkCheck,
  RefreshCw,
} from "lucide-react";
import { getSubjectBySlug } from "../syllabus";
import MathText from "../components/MathText";
import { saveCompletedPaper } from "./SavedPapersPage";

async function parseJsonResponse(res, fallbackError) {
  const rawText = await res.text();
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error(
      rawText.trim() || `${fallbackError} (HTTP ${res.status})`
    );
  }
  if (!res.ok) {
    throw new Error(data.error || `${fallbackError} (HTTP ${res.status})`);
  }
  return data;
}

function AutoExpandAnswerBox({
  value,
  onChange,
  placeholder,
  disabled = false,
  minRows = 1,
  maxHeightPx = 220,
  className = "",
}) {
  const textareaRef = useRef(null);

  const resizeBox = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, maxHeightPx);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeightPx ? "auto" : "hidden";
  }, [maxHeightPx]);

  useEffect(() => {
    resizeBox();
  }, [value, resizeBox]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && e.shiftKey) {
      requestAnimationFrame(resizeBox);
    }
  };

  return (
    <textarea
      ref={textareaRef}
      rows={minRows}
      disabled={disabled}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        resizeBox();
      }}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      className={`w-full rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all resize-none disabled:bg-slate-100 disabled:text-slate-400 ${className}`}
    />
  );
}

export default function BatchExamPage({
  difficulty,
  activeSessionId,
  onStatsUpdate,
  onSessionsUpdate,
}) {
  const { subjectSlug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const subject = getSubjectBySlug(subjectSlug);
  const routeState = location.state || {};

  const [countInput, setCountInput] = useState(
    Math.min(20, Math.max(1, Number(routeState.count) || 5))
  );
  const [topicId, setTopicId] = useState(
    routeState.topicId || "mixed-questions"
  );
  const [paperDifficulty, setPaperDifficulty] = useState(
    routeState.difficulty || difficulty || "mixed"
  );

  const [loadingPaper, setLoadingPaper] = useState(false);
  const [submittingPaper, setSubmittingPaper] = useState(false);
  const [error, setError] = useState("");
  const [paperData, setPaperData] = useState(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const [responses, setResponses] = useState({});
  const [answerSheetResult, setAnswerSheetResult] = useState(null);

  // Per-question recheck state (isolated to each questionId)
  const [recheckingIds, setRecheckingIds] = useState({});
  const [recheckByQuestionId, setRecheckByQuestionId] = useState({});

  const abortControllerRef = useRef(null);
  const userStoppedRef = useRef(false);
  const requestSeqRef = useRef(0);

  const stopGenerating = useCallback(() => {
    userStoppedRef.current = true;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoadingPaper(false);
    setError("Generation stopped.");
  }, []);

  const generatePaper = useCallback(
    async (targetCount, targetTopicId, targetDiff) => {
      if (!subject) return;

      const reqId = ++requestSeqRef.current;
      userStoppedRef.current = false;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const safeCount = Math.min(20, Math.max(1, Number(targetCount) || 5));

      setLoadingPaper(true);
      setError("");
      setPaperData(null);
      setAnswerSheetResult(null);
      setSavedNotice(false);
      setResponses({});
      setRecheckingIds({});
      setRecheckByQuestionId({});

      try {
        const res = await fetch("/api/exam/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            subjectCode: subject.code,
            topicId: targetTopicId,
            difficulty: targetDiff,
            sessionId: activeSessionId,
            count: safeCount,
          }),
        });
        const data = await parseJsonResponse(
          res,
          "Failed to generate exam paper."
        );

        if (reqId !== requestSeqRef.current || controller.signal.aborted) {
          return;
        }

        setPaperData(data);
        const initialMap = {};
        for (const q of data.questions || []) {
          initialMap[q.id] = { answer: "", working: "" };
        }
        setResponses(initialMap);
        if (data.sessions && onSessionsUpdate) {
          onSessionsUpdate(data.sessions);
        }
      } catch (err) {
        if (reqId !== requestSeqRef.current) return;
        if (err?.name === "AbortError") {
          if (userStoppedRef.current) {
            setError("Generation stopped.");
          }
          return;
        }
        setError(err.message);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        if (reqId === requestSeqRef.current) {
          setLoadingPaper(false);
        }
      }
    },
    [subject, activeSessionId, onSessionsUpdate]
  );

  useEffect(() => {
    if (!subject) return;
    generatePaper(countInput, topicId, paperDifficulty);

    return () => {
      requestSeqRef.current += 1;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject?.code]);

  if (!subject) {
    return <Navigate to="/" replace />;
  }

  const updateField = (questionId, field, value) => {
    setResponses((prev) => ({
      ...prev,
      [questionId]: {
        answer: prev[questionId]?.answer || "",
        working: prev[questionId]?.working || "",
        [field]: value,
      },
    }));
  };

  // Rechecks ONLY this single question on the answers page; other questions remain untouched
  const handleRecheckQuestion = async (item) => {
    const qKey = item.questionId ?? item.questionNumber;
    if (qKey === undefined || qKey === null) return;

    setRecheckingIds((prev) => ({ ...prev, [qKey]: true }));
    setError("");

    try {
      const res = await fetch("/api/exam/recheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectCode: subject.code,
          items: [
            {
              batchId: item.batchId || paperData?.batchId || null,
              questionId: item.questionId,
              questionNumber: item.questionNumber,
              question: item.question,
              totalMarks: item.totalMarks,
              verifiedAnswer: item.verifiedAnswer,
              verifiedSolution: item.verifiedSolution,
              studentAnswer: item.studentAnswer || "",
            },
          ],
        }),
      });
      const data = await parseJsonResponse(res, "Failed to recheck question.");
      const resultForQuestion = Array.isArray(data.results)
        ? data.results.find(
            (r) =>
              Number(r.questionId) === Number(item.questionId) ||
              Number(r.questionNumber) === Number(item.questionNumber)
          ) || data.results[0]
        : null;

      if (resultForQuestion) {
        setRecheckByQuestionId((prev) => ({
          ...prev,
          [qKey]: resultForQuestion,
        }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setRecheckingIds((prev) => ({ ...prev, [qKey]: false }));
    }
  };

  const handleEndPaper = async () => {
    if (!paperData?.questions?.length) return;
    setSubmittingPaper(true);
    setError("");
    setSavedNotice(false);
    setRecheckingIds({});
    setRecheckByQuestionId({});

    try {
      const batchId = paperData.batchId || paperData.paperId || null;
      const submissions = paperData.questions
        .filter((q) => !q.scrapped)
        .map((q, idx) => ({
          batchId: q.batchId || batchId,
          questionId: q.id,
          questionNumber: q.questionNumber || idx + 1,
          studentAnswer: responses[q.id]?.answer || "",
          studentWorking: responses[q.id]?.working || "",
        }));

      const res = await fetch("/api/exam/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectCode: subject.code,
          batchId,
          submissions,
        }),
      });
      const data = await parseJsonResponse(
        res,
        "Failed to grade exam paper."
      );

      const questionById = new Map(
        (paperData.questions || []).map((q) => [q.id, q])
      );
      const enrichedAnswerSheet = (data.answerSheet || []).map((item, idx) => {
        const matchedQ =
          questionById.get(item.questionId) || paperData.questions?.[idx];
        const fallbackMarks = Number(matchedQ?.marks) > 0 ? Number(matchedQ.marks) : 2;
        return {
          ...item,
          question:
            item.question ||
            item.question_text ||
            matchedQ?.question ||
            "",
          totalMarks:
            Number(item.totalMarks) > 0
              ? Number(item.totalMarks)
              : fallbackMarks,
          scrapped: Boolean(matchedQ?.scrapped),
        };
      });

      const finalResult = {
        ...data,
        answerSheet: enrichedAnswerSheet,
      };

      setAnswerSheetResult(finalResult);

      saveCompletedPaper(subject.code, {
        id: data.batchId || batchId || `paper_${Date.now()}`,
        batchId: data.batchId || batchId || null,
        subjectCode: subject.code,
        subjectName: subject.name,
        topicName: paperData.topicName || "Mixed Questions",
        difficulty: paperDifficulty,
        totalEarned: data.totalEarned,
        totalPossible: data.totalPossible,
        percentage: data.percentage,
        questions: paperData.questions || [],
        answerSheet: enrichedAnswerSheet,
        completedAtFormatted: new Date().toLocaleString(),
      });
      setSavedNotice(true);

      if (data.stats && onStatsUpdate) {
        onStatsUpdate(data.stats);
      }
      if (data.sessions && onSessionsUpdate) {
        onSessionsUpdate(data.sessions);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingPaper(false);
    }
  };

  const computedTotalMarks = (paperData?.questions || []).reduce((sum, q) => {
    const isScrapped =
      Boolean(q.scrapped) ||
      q.question === "Question was scrapped due to discrepancies";
    if (isScrapped) return sum;
    return sum + (Number(q.marks) > 0 ? Number(q.marks) : 2);
  }, 0);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`/${subject.slug}`)}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to {subject.name}
          </button>

          <Link
            to={`/${subject.slug}/saved-papers`}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3.5 py-2 rounded-xl transition-colors"
          >
            <BookmarkCheck className="w-4 h-4" />
            Saved Papers
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-xl border border-slate-200">
          <label className="text-xs font-semibold text-slate-600 pl-1">
            Questions (1–20):
          </label>
          <input
            type="number"
            min={1}
            max={20}
            value={countInput}
            onChange={(e) =>
              setCountInput(
                Math.min(20, Math.max(1, Number(e.target.value) || 1))
              )
            }
            className="w-14 rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-slate-900 text-center"
          />
          <select
            value={topicId}
            onChange={(e) => setTopicId(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-800 bg-white"
          >
            <option value="mixed-questions">Mixed Topics</option>
            {subject.topics.map((t, idx) => (
              <option key={t.id} value={t.id}>
                {idx + 1}. {t.name}
              </option>
            ))}
          </select>
          <select
            value={paperDifficulty}
            onChange={(e) => setPaperDifficulty(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-800 bg-white capitalize"
          >
            <option value="mixed">Mixed Diff</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          <button
            type="button"
            disabled={loadingPaper || submittingPaper}
            onClick={() =>
              generatePaper(countInput, topicId, paperDifficulty)
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Paper
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>{error}</div>
        </div>
      )}

      {savedNotice && answerSheetResult && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <BookmarkCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Paper saved ({answerSheetResult.batchId || paperData?.batchId})
              with questions and answers to Saved Papers.
            </span>
          </div>
          <Link
            to={`/${subject.slug}/saved-papers`}
            className="font-bold underline text-emerald-800 hover:text-emerald-950"
          >
            View Saved Papers →
          </Link>
        </div>
      )}

      {loadingPaper ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm py-20 flex flex-col items-center justify-center text-slate-500 gap-3 px-4 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          <p className="text-sm font-semibold text-slate-700">
            Generating {countInput}-question {subject.name} exam paper...
          </p>
          <p className="text-xs text-slate-400">
            Questions are vetted and saved immediately; answers unlock when you
            end the paper.
          </p>
          <button
            type="button"
            onClick={stopGenerating}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold hover:bg-rose-100 transition-colors"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Generating
          </button>
        </div>
      ) : answerSheetResult ? (
        <div className="space-y-6">
          <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-300">
                <Award className="w-4 h-4" />
                Official Answer Sheet & Mark Breakdown
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold">
                {subject.name} ({subject.code}) — {paperData?.topicName}
              </h2>
              <p className="text-xs text-slate-300">
                Each question can be rechecked individually without modifying
                other questions.
              </p>
            </div>

            <div className="bg-white/10 border border-white/15 rounded-xl px-5 py-3 text-center shrink-0">
              <div className="text-2xl font-extrabold text-white">
                {answerSheetResult.totalEarned} /{" "}
                {answerSheetResult.totalPossible}
              </div>
              <div className="text-xs font-semibold text-indigo-200">
                {answerSheetResult.percentage}% Total Marks
              </div>
            </div>
          </div>

          {answerSheetResult.answerSheet.map((item, idx) => {
            const qKey = item.questionId ?? item.questionNumber ?? idx;
            const isRechecking = Boolean(recheckingIds[qKey]);
            const recheckInfo = recheckByQuestionId[qKey];
            const isScrapped =
              Boolean(item.scrapped) ||
              item.question === "Question was scrapped due to discrepancies";
            const itemTotalMarks =
              Number(item.totalMarks) > 0 ? Number(item.totalMarks) : 2;

            return (
              <div
                key={`${item.batchId || "b"}_${qKey}`}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                    {isScrapped ? (
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                    ) : item.isFullyCorrect ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600" />
                    )}
                    <span>Question {item.questionNumber || idx + 1}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isScrapped && (
                      <button
                        type="button"
                        disabled={isRechecking}
                        onClick={() => handleRecheckQuestion(item)}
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
                      {item.marksAwarded} / {itemTotalMarks} Marks
                    </span>
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  {isScrapped ? (
                    <div className="rounded-xl p-4 bg-amber-50 border border-amber-300 text-amber-950 text-sm font-bold">
                      Question was scrapped due to discrepancies
                    </div>
                  ) : (
                    <>
                      <div className="text-sm sm:text-base text-slate-900">
                        <MathText text={item.question} />
                        <span className="ml-2 font-bold text-slate-600">
                          [{itemTotalMarks}]
                        </span>
                      </div>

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
                                <MathText text={recheckInfo.recheckedAnswer} />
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

                      <div
                        className={`rounded-xl p-3.5 border text-xs flex items-start gap-2.5 ${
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
                          <span className="font-bold">
                            Question-Answer Cross-Check:{" "}
                          </span>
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
                            Verified Answer & Model Solution
                          </div>
                          <div className="font-bold text-slate-900">
                            <MathText text={item.verifiedAnswer} />
                          </div>
                          <div className="text-xs text-slate-700 pt-1">
                            <MathText text={item.verifiedSolution} />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Mark-by-Mark Breakdown
                        </div>
                        <div className="space-y-2">
                          {item.markBreakdown?.map((m, mIdx) => (
                            <div
                              key={mIdx}
                              className={`p-3 rounded-xl border flex items-start gap-3 text-xs sm:text-sm ${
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

                      <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-700">
                        <span className="font-bold text-slate-900">
                          Examiner Note:{" "}
                        </span>
                        <MathText text={item.examinerComment} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        paperData && (
          <div className="space-y-6">
            <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                  Exam Paper In Progress • Answers Locked
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold mt-0.5">
                  {subject.name} ({subject.code}) — {paperData.topicName}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  {paperData.questions.length} questions •{" "}
                  {Number(paperData.totalMarks) > 0
                    ? Number(paperData.totalMarks)
                    : computedTotalMarks}{" "}
                  total marks
                </p>
              </div>

              <button
                type="button"
                disabled={submittingPaper}
                onClick={handleEndPaper}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-50 transition-colors shadow-sm"
              >
                {submittingPaper ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FlagOff className="w-4 h-4" />
                )}
                {submittingPaper ? "Marking Paper..." : "End Paper"}
              </button>
            </div>

            {paperData.questions.map((q) => {
              const r = responses[q.id] || { answer: "", working: "" };
              const qMarks = Number(q.marks) > 0 ? Number(q.marks) : 2;
              const isScrapped =
                Boolean(q.scrapped) ||
                q.question === "Question was scrapped due to discrepancies";

              return (
                <div
                  key={q.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800">
                      Question {q.questionNumber}
                      {q.topicLabel ? ` • ${q.topicLabel}` : ""}
                    </span>
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
                      [{qMarks} {qMarks === 1 ? "mark" : "marks"}]
                    </span>
                  </div>

                  {isScrapped ? (
                    <div className="rounded-xl p-4 bg-amber-50 border border-amber-300 text-amber-950 text-sm font-bold">
                      Question was scrapped due to discrepancies
                    </div>
                  ) : (
                    <>
                      <div className="text-sm sm:text-base text-slate-900">
                        <MathText text={q.question} />
                        <span className="ml-2 font-bold text-slate-600">
                          [{qMarks}]
                        </span>
                      </div>

                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                              Final Answer
                            </label>
                            <span className="text-[11px] text-slate-400">
                              Shift + Enter to expand & add a new line
                            </span>
                          </div>
                          <AutoExpandAnswerBox
                            minRows={1}
                            maxHeightPx={220}
                            value={r.answer}
                            onChange={(val) => updateField(q.id, "answer", val)}
                            placeholder="Enter your final answer (Shift + Enter for new line)..."
                            className="px-3.5 py-2"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                            Working (Optional)
                          </label>
                          <AutoExpandAnswerBox
                            minRows={3}
                            maxHeightPx={320}
                            value={r.working}
                            onChange={(val) => updateField(q.id, "working", val)}
                            placeholder="Write your working steps..."
                            className="px-3.5 py-2 font-mono"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={submittingPaper}
                onClick={handleEndPaper}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-50 transition-colors shadow-sm"
              >
                {submittingPaper ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FlagOff className="w-4 h-4" />
                )}
                {submittingPaper
                  ? "Marking Paper..."
                  : "End Paper & View Answers"}
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
}
