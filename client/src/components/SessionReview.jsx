import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Plus,
  History,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Loader2,
} from "lucide-react";
import MathText from "./MathText";

export default function SessionReview({
  subject,
  sessions,
  activeSessionId,
  onNewSession,
  onBack,
}) {
  const [selectedSessionId, setSelectedSessionId] = useState(
    activeSessionId || sessions[0]?.id || null
  );
  const [questions, setQuestions] = useState([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    if (!selectedSessionId && sessions.length > 0) {
      setSelectedSessionId(sessions[0].id);
    }
  }, [sessions, selectedSessionId]);

  useEffect(() => {
    if (!selectedSessionId) return;
    setLoadingQuestions(true);
    setExpandedId(null);
    fetch(`/api/sessions/${selectedSessionId}/questions`)
      .then((res) => res.json())
      .then((data) => {
        if (data.questions) setQuestions(data.questions);
      })
      .catch((err) => console.error("Failed to load session questions:", err))
      .finally(() => setLoadingQuestions(false));
  }, [selectedSessionId]);

  const currentSession =
    sessions.find((s) => s.id === selectedSessionId) || sessions[0] || null;

  const sessionPct =
    currentSession && currentSession.marks_possible > 0
      ? Math.round((currentSession.marks_earned / currentSession.marks_possible) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Topics
        </button>

        <button
          onClick={async () => {
            const created = await onNewSession();
            if (created?.id) setSelectedSessionId(created.id);
          }}
          className="inline-flex items-center gap-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-xl shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Start New Session
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          <History className="w-4 h-4 text-indigo-600" />
          {subject.name} ({subject.code}) — Study Sessions
        </div>

        {sessions.length === 0 ? (
          <p className="text-sm text-slate-500">
            No study sessions yet for {subject.name}. Start a topic to begin your first session.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {sessions.map((sess) => {
              const isSelected = sess.id === selectedSessionId;
              const pct =
                sess.marks_possible > 0
                  ? Math.round((sess.marks_earned / sess.marks_possible) * 100)
                  : 0;
              return (
                <button
                  key={sess.id}
                  onClick={() => setSelectedSessionId(sess.id)}
                  className={`px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                    isSelected
                      ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <span>{sess.title || `Session #${sess.id}`}</span>
                    {sess.id === activeSessionId && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          isSelected
                            ? "bg-indigo-500 text-white"
                            : "bg-indigo-100 text-indigo-700"
                        }`}
                      >
                        Active
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      isSelected ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    {sess.marks_earned}/{sess.marks_possible} marks ({pct}%) • {sess.attempted} done
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {currentSession && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Session Score
              </div>
              <div className="text-lg font-extrabold text-indigo-600 mt-0.5">
                {currentSession.marks_earned} / {currentSession.marks_possible}
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Accuracy
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                {sessionPct}%
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Attempted
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-0.5">
                {currentSession.attempted} / {currentSession.total_generated}
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">
                Full-Mark Questions
              </div>
              <div className="text-lg font-extrabold text-emerald-600 mt-0.5">
                {currentSession.correct}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
          Questions in {currentSession?.title || "Selected Session"} ({questions.length})
        </h3>

        {loadingQuestions ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            Loading session questions...
          </div>
        ) : questions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No questions generated in this session yet.
          </div>
        ) : (
          questions.map((q) => {
            const isExpanded = expandedId === q.id;
            const topicObj = subject.topics.find((t) => t.id === q.topic_id);
            const topicLabel =
              topicObj?.name ||
              (q.topic_id === "mixed-questions" ? "Mixed Questions" : q.topic_id);

            return (
              <div
                key={q.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : q.id)}
                  className="w-full text-left p-4 sm:p-5 flex items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                        {topicLabel}
                      </span>
                      <span className="capitalize text-slate-500 font-medium">
                        {q.difficulty}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="font-semibold text-slate-700">
                        [{q.marks} {q.marks === 1 ? "mark" : "marks"}]
                      </span>
                      {q.answered ? (
                        q.is_correct ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {q.marks_earned ?? q.marks}/{q.marks}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full font-semibold">
                            <XCircle className="w-3.5 h-3.5" />
                            {q.marks_earned ?? 0}/{q.marks}
                          </span>
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          Unanswered
                        </span>
                      )}
                    </div>

                    <div className="text-sm sm:text-base text-slate-900 line-clamp-2">
                      <MathText text={q.question_text} />
                    </div>
                  </div>

                  <span className="text-slate-400 shrink-0 mt-1">
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5" />
                    ) : (
                      <ChevronDown className="w-5 h-5" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-100 space-y-4 text-sm bg-slate-50/40">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Full Question
                      </div>
                      <div className="text-slate-900">
                        <MathText text={q.question_text} />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Your Final Answer
                        </div>
                        <div className="text-slate-800 font-medium">
                          {q.student_answer ? q.student_answer : "—"}
                        </div>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 mb-1">
                          Official Answer
                        </div>
                        <div className="text-slate-900 font-semibold">
                          <MathText text={q.correct_answer} />
                        </div>
                      </div>
                    </div>

                    {q.student_working && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Your Working
                        </div>
                        <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap">
                          {q.student_working}
                        </pre>
                      </div>
                    )}

                    <div className="bg-indigo-50/50 p-3.5 rounded-xl border border-indigo-100 space-y-1.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                        Model Solution
                      </div>
                      <div className="text-slate-800">
                        <MathText text={q.model_solution} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
