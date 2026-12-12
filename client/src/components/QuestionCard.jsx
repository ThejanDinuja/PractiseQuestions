import React, { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  SkipForward,
  CheckCircle2,
  XCircle,
  FileCheck2,
  Loader2,
  AlertCircle,
  Award,
  Lightbulb,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ListChecks,
} from "lucide-react";
import MathText from "./MathText";

function AutoExpandTextarea({
  value,
  onChange,
  onSubmit,
  placeholder,
  minRows = 1,
  maxHeightPx = 260,
  disabled = false,
  className = "",
}) {
  const textareaRef = useRef(null);

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, maxHeightPx);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeightPx ? "auto" : "hidden";
  };

  useEffect(() => {
    resizeTextarea();
  }, [value]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && e.shiftKey) {
      requestAnimationFrame(resizeTextarea);
      return;
    }

    if (e.key === "Enter" && !e.shiftKey && typeof onSubmit === "function") {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <textarea
      ref={textareaRef}
      rows={minRows}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        onChange(e.target.value);
        resizeTextarea();
      }}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      className={`w-full rounded-xl border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all resize-none ${className}`}
    />
  );
}

function SingleQuestionPanel({
  item,
  index = null,
  subject,
  topic,
  isGenerating,
  onStatsUpdate,
  onSessionsUpdate,
  onQuestionAnswered,
  hideHeaderMeta = false,
}) {
  const [studentAnswer, setStudentAnswer] = useState("");
  const [studentWorking, setStudentWorking] = useState("");

  const [revealedSolution, setRevealedSolution] = useState(null);
  const [showAnswerBox, setShowAnswerBox] = useState(false);
  const [loadingReveal, setLoadingReveal] = useState(false);

  const [answerResult, setAnswerResult] = useState(null);
  const [workingResult, setWorkingResult] = useState(null);

  const [checkingAnswer, setCheckingAnswer] = useState(false);
  const [checkingWorking, setCheckingWorking] = useState(false);
  const [localError, setLocalError] = useState("");

  const [showConcept, setShowConcept] = useState(false);
  const [conceptData, setConceptData] = useState(null);
  const [loadingConcept, setLoadingConcept] = useState(false);

  useEffect(() => {
    setStudentAnswer("");
    setStudentWorking("");
    setRevealedSolution(null);
    setShowAnswerBox(false);
    setLoadingReveal(false);
    setAnswerResult(null);
    setWorkingResult(null);
    setLocalError("");
    setShowConcept(false);
    setConceptData(null);
    setLoadingConcept(false);
  }, [item?.id]);

  const handleToggleRevealAnswer = async () => {
    if (showAnswerBox) {
      setShowAnswerBox(false);
      return;
    }

    setShowAnswerBox(true);
    if (revealedSolution || !item?.id) return;

    setLoadingReveal(true);
    setLocalError("");
    try {
      const res = await fetch(`/api/questions/${item.id}/solution`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to reveal answer.");
      }
      setRevealedSolution(data);
    } catch (err) {
      setLocalError(err.message);
      setShowAnswerBox(false);
    } finally {
      setLoadingReveal(false);
    }
  };

  const handleCheckAnswer = async () => {
    if (!studentAnswer.trim()) {
      setLocalError("Enter your final answer in the box above first.");
      return;
    }
    setLocalError("");
    setCheckingAnswer(true);
    try {
      const res = await fetch("/api/check-answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: item.id,
          studentAnswer,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to check answer.");
      setAnswerResult(data);
      if (onQuestionAnswered) onQuestionAnswered();
      if (data.stats && onStatsUpdate) onStatsUpdate(data.stats);
      if (data.sessions && onSessionsUpdate) onSessionsUpdate(data.sessions);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setCheckingAnswer(false);
    }
  };

  const handleToggleConcept = async () => {
    if (showConcept) {
      setShowConcept(false);
      return;
    }

    setShowConcept(true);
    if (conceptData) return;

    setLoadingConcept(true);
    setLocalError("");
    try {
      const res = await fetch("/api/explain-concept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: item.id,
          studentAnswer,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load concept explanation.");
      }
      setConceptData(data);
    } catch (err) {
      setLocalError(err.message);
      setShowConcept(false);
    } finally {
      setLoadingConcept(false);
    }
  };

  const handleCheckWorking = async () => {
    if (!studentWorking.trim() && !studentAnswer.trim()) {
      setLocalError(
        "Write your step-by-step working (or final answer) before checking working."
      );
      return;
    }
    setLocalError("");
    setCheckingWorking(true);
    try {
      const res = await fetch("/api/check-working", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: item.id,
          studentAnswer,
          studentWorking,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to check working.");
      setWorkingResult(data);
      if (onQuestionAnswered) onQuestionAnswered();
      if (data.stats && onStatsUpdate) onStatsUpdate(data.stats);
      if (data.sessions && onSessionsUpdate) onSessionsUpdate(data.sessions);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setCheckingWorking(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {!hideHeaderMeta && (
          <div className="bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-medium text-slate-300">
              <span className="text-white font-semibold">
                {subject.name} ({subject.code})
              </span>{" "}
              • {topic.name}
            </div>
            {item && !isGenerating && (
              <span className="text-xs font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 px-2.5 py-1 rounded-full">
                [{item.marks} {item.marks === 1 ? "mark" : "marks"}]
              </span>
            )}
          </div>
        )}

        <div className="p-5 sm:p-7 space-y-6">
          {index !== null && (
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800">
                Question {index + 1}
                {item.sampledTopicName ? ` • ${item.sampledTopicName}` : ""}
              </span>
              <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
                [{item.marks} {item.marks === 1 ? "mark" : "marks"}]
              </span>
            </div>
          )}

          <div className="text-base sm:text-lg text-slate-900 font-normal">
            <MathText text={item.question} />
            <span className="ml-2 font-bold text-slate-700">[{item.marks}]</span>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-100">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Final Answer
                </label>
                <span className="text-[11px] text-slate-400">
                  Shift + Enter for new line • Enter to check
                </span>
              </div>
              <AutoExpandTextarea
                minRows={1}
                maxHeightPx={180}
                value={studentAnswer}
                onChange={setStudentAnswer}
                onSubmit={handleCheckAnswer}
                placeholder={"(a) 12.5 cm\n(b) x = 4 or x = -2"}
                className="px-4 py-2.5 sm:text-base"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Working / Method (Optional — for Examiner Feedback)
                </label>
                <span className="text-[11px] text-slate-400">
                  Show formulas, substitutions & intermediate steps
                </span>
              </div>
              <AutoExpandTextarea
                minRows={4}
                maxHeightPx={320}
                value={studentWorking}
                onChange={setStudentWorking}
                placeholder={
                  "Step 1: Write formula or equation...\nStep 2: Substitute values...\nStep 3: Simplify to final answer..."
                }
                className="px-4 py-3 font-mono"
              />
            </div>
          </div>

          {localError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {localError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleCheckAnswer}
                disabled={checkingAnswer || checkingWorking}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {checkingAnswer ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Check Answer
              </button>

              <button
                type="button"
                onClick={handleCheckWorking}
                disabled={checkingAnswer || checkingWorking}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                {checkingWorking ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileCheck2 className="w-4 h-4" />
                )}
                Check Working
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleRevealAnswer}
              disabled={loadingReveal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-300 text-sm font-semibold hover:bg-amber-100 disabled:opacity-50 transition-colors"
            >
              {loadingReveal ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : showAnswerBox ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
              {showAnswerBox ? "Hide Answer" : "Reveal Answer"}
            </button>
          </div>

          {showAnswerBox && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Hidden Answer & Mark Scheme (Revealed)
              </div>
              {loadingReveal ? (
                <p className="text-xs text-slate-500">Loading answer...</p>
              ) : (
                revealedSolution && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-4 space-y-3 text-sm text-slate-800">
                    <div>
                      <span className="font-bold text-slate-900">
                        Answer:{" "}
                      </span>
                      <MathText text={revealedSolution.correct_answer} />
                    </div>
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                        Model Solution
                      </div>
                      <MathText text={revealedSolution.model_solution} />
                    </div>
                    {Array.isArray(revealedSolution.mark_scheme) &&
                      revealedSolution.mark_scheme.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-amber-200/80">
                          <div className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                            Mark Scheme
                          </div>
                          {revealedSolution.mark_scheme.map((m, i) => (
                            <div
                              key={i}
                              className="flex items-start gap-2 text-xs text-slate-700"
                            >
                              <span className="font-extrabold px-1.5 py-0.5 rounded bg-slate-900 text-white shrink-0">
                                {m.code}
                              </span>
                              <MathText text={m.criterion} />
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {answerResult && !workingResult && (
        <div
          className={`rounded-2xl border p-5 sm:p-6 shadow-sm ${
            answerResult.is_correct
              ? "bg-emerald-50/70 border-emerald-200"
              : "bg-rose-50/70 border-rose-200"
          }`}
        >
          <div className="flex items-start gap-3">
            {answerResult.is_correct ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-3 flex-1">
              <div className="space-y-1.5">
                <h4
                  className={`font-bold text-base ${
                    answerResult.is_correct
                      ? "text-emerald-900"
                      : "text-rose-900"
                  }`}
                >
                  {answerResult.is_correct
                    ? "Correct Answer!"
                    : "Not Quite Right"}
                </h4>
                <div className="text-sm text-slate-800">
                  <span className="font-semibold">Official Answer: </span>
                  <MathText text={answerResult.correct_answer} />
                </div>
                <p className="text-sm text-slate-700">
                  <MathText text={answerResult.feedback} />
                </p>
              </div>

              {Array.isArray(answerResult.step_marks) &&
                answerResult.step_marks.length > 0 && (
                  <div className="pt-3 border-t border-slate-200/80 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Working Steps & Mark Allocation
                    </div>
                    <div className="space-y-2">
                      {answerResult.step_marks.map((markItem, idx) => (
                        <div
                          key={idx}
                          className="bg-white/90 rounded-xl border border-slate-200/90 p-3 flex items-start gap-3 text-xs sm:text-sm"
                        >
                          <span className="font-extrabold px-2 py-0.5 rounded-md bg-slate-900 text-white shrink-0">
                            {markItem.code}
                          </span>
                          <div className="space-y-0.5">
                            <div className="font-medium text-slate-900">
                              <MathText
                                text={markItem.step || markItem.criterion}
                              />
                            </div>
                            {markItem.step && markItem.criterion && (
                              <div className="text-xs text-slate-500">
                                <MathText text={markItem.criterion} />
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {!answerResult.is_correct && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleToggleConcept}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800 bg-white/90 hover:bg-white border border-rose-200 px-3 py-1.5 rounded-lg transition-colors shadow-sm"
                  >
                    {loadingConcept ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                    )}
                    {showConcept
                      ? "Hide Concept Explanation"
                      : "Explain Why / Concept"}
                    {showConcept ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {showConcept && (
                    <div className="mt-3 rounded-xl bg-white border border-rose-200/90 p-4 text-sm text-slate-700 space-y-2.5 shadow-sm">
                      {loadingConcept ? (
                        <p className="text-xs text-slate-500">
                          Breaking down the underlying concept...
                        </p>
                      ) : (
                        conceptData && (
                          <>
                            <div className="font-bold text-slate-900">
                              <MathText text={conceptData.concept_title} />
                            </div>
                            <div>
                              <MathText text={conceptData.explanation} />
                            </div>
                            {conceptData.common_pitfall && (
                              <div className="text-xs bg-amber-50 text-amber-900 border border-amber-200 rounded-lg px-3 py-2">
                                <span className="font-bold">Exam Tip: </span>
                                <MathText text={conceptData.common_pitfall} />
                              </div>
                            )}
                          </>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {workingResult && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div
            className={`px-5 py-4 border-b flex items-center justify-between ${
              workingResult.is_fully_correct
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-amber-50 border-amber-200 text-amber-900"
            }`}
          >
            <div className="flex items-center gap-2.5 font-bold">
              <Award className="w-5 h-5" />
              Examiner Report
            </div>
            <span className="text-sm font-extrabold px-3 py-1 rounded-full bg-white shadow-sm">
              Score: {workingResult.marks_awarded} / {workingResult.total_marks}
            </span>
          </div>

          <div className="p-5 sm:p-6 space-y-6">
            <div className="text-sm text-slate-700 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
              <MathText text={workingResult.examiner_summary} />
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Mark Scheme Breakdown
              </h4>
              <div className="space-y-2.5">
                {workingResult.mark_breakdown?.map((bItem, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                      bItem.earned
                        ? "bg-emerald-50/50 border-emerald-200"
                        : "bg-rose-50/50 border-rose-200"
                    }`}
                  >
                    <span
                      className={`text-xs font-extrabold px-2 py-1 rounded-md shrink-0 ${
                        bItem.earned
                          ? "bg-emerald-600 text-white"
                          : "bg-rose-600 text-white"
                      }`}
                    >
                      {bItem.code} {bItem.earned ? "✓" : "✗"}
                    </span>
                    <div className="text-sm space-y-1">
                      <div className="font-semibold text-slate-900">
                        <MathText text={bItem.criterion} />
                      </div>
                      <div className="text-slate-600 text-xs">
                        <MathText text={bItem.comment} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 mb-2">
                Full Model Solution
              </h4>
              <div className="bg-indigo-50/40 border border-indigo-100 rounded-xl p-4 text-sm text-slate-800 space-y-2">
                <MathText text={workingResult.model_solution} />
                <div className="pt-2 mt-2 border-t border-indigo-100 font-bold text-slate-900">
                  Final Answer: <MathText text={workingResult.correct_answer} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function QuestionCard({
  subject,
  topic,
  difficulty,
  onSelectDifficulty,
  questionCount = 1,
  onChangeQuestionCount,
  onGenerateBatch,
  batchQuestions = [],
  questionData,
  isGenerating,
  error,
  onSkipQuestion,
  onNextQuestion,
  onQuestionAnswered,
  onChangeTopic,
  onStatsUpdate,
  onSessionsUpdate,
}) {
  const skipHandler = onSkipQuestion || onNextQuestion;
  const isBatchMode =
    Array.isArray(batchQuestions) && batchQuestions.length > 1;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onChangeTopic}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Change Topic
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
            {["mixed", "easy", "medium", "hard"].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onSelectDifficulty(lvl)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  difficulty === lvl
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          {typeof onGenerateBatch === "function" && (
            <div className="flex items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200">
              <ListChecks className="w-4 h-4 text-indigo-600" />
              <label
                htmlFor="question-count-input"
                className="text-xs font-semibold text-slate-600"
              >
                Count:
              </label>
              <input
                id="question-count-input"
                type="number"
                min={1}
                max={5}
                value={questionCount}
                onChange={(e) => {
                  const val = Math.min(
                    5,
                    Math.max(1, Number(e.target.value) || 1)
                  );
                  if (onChangeQuestionCount) onChangeQuestionCount(val);
                }}
                className="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-xs font-bold text-slate-900 text-center"
              />
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => onGenerateBatch(questionCount)}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                Generate Set
              </button>
            </div>
          )}
        </div>
      </div>

      {isGenerating ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm py-16 flex flex-col items-center justify-center text-slate-500 gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          <p className="text-sm font-medium">
            {questionCount > 1
              ? `Drafting ${questionCount} Cambridge IGCSE questions (answers stay hidden until requested)...`
              : "Drafting a Cambridge IGCSE question..."}
          </p>
        </div>
      ) : error && (!batchQuestions || batchQuestions.length === 0) ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Could not load question</p>
              <p className="mt-0.5">{error}</p>
              <button
                type="button"
                onClick={skipHandler}
                className="mt-3 px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      ) : isBatchMode ? (
        <div className="space-y-6">
          {error && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
          <div className="bg-slate-900 text-white px-5 py-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-medium text-slate-300">
              <span className="text-white font-semibold">
                {subject.name} ({subject.code})
              </span>{" "}
              • {topic.name} ({batchQuestions.length} questions — answers hidden
              until revealed)
            </div>
          </div>
          {batchQuestions.map((qItem, idx) => (
            <SingleQuestionPanel
              key={qItem.id}
              item={qItem}
              index={idx}
              subject={subject}
              topic={topic}
              isGenerating={isGenerating}
              hideHeaderMeta
              onStatsUpdate={onStatsUpdate}
              onSessionsUpdate={onSessionsUpdate}
              onQuestionAnswered={onQuestionAnswered}
            />
          ))}
        </div>
      ) : (
        questionData && (
          <>
            <SingleQuestionPanel
              item={questionData}
              index={null}
              subject={subject}
              topic={topic}
              isGenerating={isGenerating}
              onStatsUpdate={onStatsUpdate}
              onSessionsUpdate={onSessionsUpdate}
              onQuestionAnswered={onQuestionAnswered}
            />

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={skipHandler}
                disabled={isGenerating}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white text-slate-700 border border-slate-300 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                <SkipForward className="w-4 h-4" />
                Skip Question
              </button>

              {onNextQuestion && (
                <button
                  type="button"
                  onClick={onNextQuestion}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                >
                  Next Question
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
