import React, { useState, useEffect, useCallback, useRef } from "react";
import { BrowserRouter, Routes, Route, Link, useLocation, Navigate } from "react-router-dom";
import { GraduationCap, History } from "lucide-react";
import { getSubjectBySlug } from "./syllabus";
import HomePage from "./pages/HomePage";
import SubjectTopicsPage from "./pages/SubjectTopicsPage";
import PracticePage from "./pages/PracticePage";
import BatchExamPage from "./pages/BatchExamPage";
import SavedPapersPage from "./pages/SavedPapersPage";
import SessionsPage from "./pages/SessionsPage";

const SLOT_CACHE_KEY = "igcse_unanswered_question_slots_v1";

function readSlotCache() {
  try {
    return JSON.parse(sessionStorage.getItem(SLOT_CACHE_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeSlotCache(cache) {
  try {
    sessionStorage.setItem(SLOT_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function makeSlotKey(subjectCode, topicId, diffLevel, sessionId) {
  return `${subjectCode}:${topicId}:${diffLevel || "mixed"}:${sessionId || "default"}`;
}

function AppShell() {
  const location = useLocation();
  const pathParts = location.pathname.split("/").filter(Boolean);

  const matchedSubject = getSubjectBySlug(pathParts[0]);
  const isSessionsRoute = Boolean(matchedSubject && pathParts[1] === "sessions");
  const isBatchRoute = Boolean(matchedSubject && pathParts[1] === "batch");
  const isSavedPapersRoute = Boolean(
    matchedSubject &&
      (pathParts[1] === "saved-papers" || pathParts[1] === "savedpapers")
  );
  const activeTopicObj =
    matchedSubject &&
    pathParts.length >= 2 &&
    !isSessionsRoute &&
    !isBatchRoute &&
    !isSavedPapersRoute
      ? pathParts[1] === "mixed-questions"
        ? { id: "mixed-questions", name: "Mixed Questions" }
        : matchedSubject.topics.find((t) => t.id === pathParts[1])
      : null;

  const [difficulty, setDifficulty] = useState("mixed");
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);

  const [questionData, setQuestionData] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");
  const [stats, setStats] = useState({});

  const slotCacheRef = useRef(readSlotCache());
  const questionRef = useRef(questionData);
  questionRef.current = questionData;
  const activeFetchRef = useRef(null);

  const saveToSlotCache = useCallback((key, value) => {
    const next = { ...slotCacheRef.current };
    if (value) {
      next[key] = value;
    } else {
      delete next[key];
    }
    slotCacheRef.current = next;
    writeSlotCache(next);
  }, []);

  const handleStopGenerating = useCallback(() => {
    if (activeFetchRef.current) {
      activeFetchRef.current.abort();
      activeFetchRef.current = null;
    }
    setIsGenerating(false);
  }, []);

  useEffect(() => {
    fetch("/api/stats")
      .then((res) => res.json())
      .then((data) => {
        if (data.stats) setStats(data.stats);
      })
      .catch((err) => console.error("Failed to fetch stats:", err));
  }, []);

  const loadSessionsForSubject = useCallback(async (subjectCode) => {
    try {
      const res = await fetch(`/api/sessions?subjectCode=${subjectCode}`);
      const data = await res.json();
      if (res.ok) {
        setSessions(data.sessions || []);
        setActiveSessionId(data.activeSessionId || null);
      }
    } catch (err) {
      console.error("Failed to load sessions:", err);
    }
  }, []);

  useEffect(() => {
    if (!matchedSubject) {
      setSessions([]);
      setActiveSessionId(null);
      return;
    }
    loadSessionsForSubject(matchedSubject.code);
  }, [matchedSubject?.code, loadSessionsForSubject]);

  const handleNewSession = async () => {
    if (!matchedSubject) return null;
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectCode: matchedSubject.code }),
      });
      const data = await res.json();
      if (!res.ok) return null;
      setActiveSessionId(data.session.id);
      setSessions(data.sessions || []);
      return data.session;
    } catch (err) {
      console.error("Failed to start new session:", err);
      return null;
    }
  };

  const fetchQuestion = useCallback(
    async (
      subjectCode,
      topicObj,
      diffLevel,
      sessionId,
      { forceSkip = false, clearCurrentSlot = false } = {}
    ) => {
      const targetKey = makeSlotKey(subjectCode, topicObj.id, diffLevel, sessionId);

      if (clearCurrentSlot) {
        saveToSlotCache(targetKey, null);
      }

      if (!forceSkip && !clearCurrentSlot && slotCacheRef.current[targetKey]) {
        setError("");
        setIsGenerating(false);
        setQuestionData(slotCacheRef.current[targetKey]);
        return;
      }

      if (activeFetchRef.current) {
        activeFetchRef.current.abort();
      }
      const controller = new AbortController();
      activeFetchRef.current = controller;

      const currentDisplayed = questionRef.current;
      const skipQuestionId =
        forceSkip && currentDisplayed?.id ? currentDisplayed.id : null;

      setIsGenerating(true);
      setError("");
      setQuestionData(null);

      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            subjectCode,
            topicId: topicObj.id,
            difficulty: diffLevel,
            sessionId,
            forceSkip,
            skipQuestionId,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to generate question.");

        if (controller.signal.aborted) return;

        const resolvedKey = makeSlotKey(
          subjectCode,
          topicObj.id,
          diffLevel,
          data.sessionId || sessionId
        );
        saveToSlotCache(resolvedKey, data);
        setQuestionData(data);
        if (data.sessionId) setActiveSessionId(data.sessionId);
        if (data.sessions) setSessions(data.sessions);
      } catch (err) {
        if (err?.name === "AbortError") {
          setError("Generation stopped.");
        } else {
          setError(err.message);
        }
      } finally {
        if (activeFetchRef.current === controller) {
          activeFetchRef.current = null;
        }
        setIsGenerating(false);
      }
    },
    [saveToSlotCache]
  );

  const handleStartTopic = useCallback(
    (subjectCode, topicObj) => {
      fetchQuestion(subjectCode, topicObj, difficulty, activeSessionId, {
        forceSkip: false,
      });
    },
    [fetchQuestion, difficulty, activeSessionId]
  );

  const handleSelectDifficulty = useCallback(
    (newDiff) => {
      setDifficulty(newDiff);
      if (matchedSubject && activeTopicObj) {
        fetchQuestion(matchedSubject.code, activeTopicObj, newDiff, activeSessionId, {
          forceSkip: false,
        });
      }
    },
    [fetchQuestion, matchedSubject, activeTopicObj, activeSessionId]
  );

  const handleSkipQuestion = useCallback(() => {
    if (matchedSubject && activeTopicObj) {
      fetchQuestion(
        matchedSubject.code,
        activeTopicObj,
        difficulty,
        activeSessionId,
        { forceSkip: true }
      );
    }
  }, [fetchQuestion, matchedSubject, activeTopicObj, difficulty, activeSessionId]);

  const handleNextQuestionAfterAttempt = useCallback(() => {
    if (matchedSubject && activeTopicObj) {
      fetchQuestion(
        matchedSubject.code,
        activeTopicObj,
        difficulty,
        activeSessionId,
        { forceSkip: false, clearCurrentSlot: true }
      );
    }
  }, [fetchQuestion, matchedSubject, activeTopicObj, difficulty, activeSessionId]);

  const handleQuestionAnswered = useCallback(() => {
    if (!matchedSubject || !activeTopicObj) return;
    const key = makeSlotKey(
      matchedSubject.code,
      activeTopicObj.id,
      difficulty,
      activeSessionId
    );
    saveToSlotCache(key, null);
  }, [matchedSubject, activeTopicObj, difficulty, activeSessionId, saveToSlotCache]);

  const handleResetStats = async (subjectCode) => {
    try {
      const res = await fetch("/api/stats/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectCode }),
      });
      const data = await res.json();
      if (data.stats) setStats(data.stats);
    } catch (err) {
      console.error("Reset error:", err);
    }
  };

  const activeSubjectStats = matchedSubject
    ? stats[matchedSubject.code] || {
        attempted: 0,
        correct: 0,
        marks_earned: 0,
        marks_possible: 0,
      }
    : null;

  const currentSessionObj = sessions.find((s) => s.id === activeSessionId);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 text-left">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 leading-none">
                IGCSE Practice
              </h1>
              <span className="text-[11px] font-medium text-slate-500">
                Cambridge Extended Revision
              </span>
            </div>
          </Link>

          {matchedSubject && (
            <div className="flex items-center gap-2.5">
              <Link
                to={`/${matchedSubject.slug}/sessions`}
                className={`inline-flex items-center gap-1.5 text-xs sm:text-sm px-3 py-1.5 rounded-full font-semibold border transition-colors ${
                  isSessionsRoute
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Sessions</span>
                {currentSessionObj && (
                  <span className="opacity-80">
                    ({currentSessionObj.marks_earned}/{currentSessionObj.marks_possible})
                  </span>
                )}
              </Link>

              <div className="hidden sm:flex items-center gap-3 text-xs sm:text-sm bg-slate-100 px-3.5 py-1.5 rounded-full font-semibold text-slate-700">
                <span>{matchedSubject.name}</span>
                <span className="text-slate-300">|</span>
                <span className="text-indigo-700">
                  {activeSubjectStats.marks_earned}/{activeSubjectStats.marks_possible} marks
                </span>
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <Routes>
          <Route path="/" element={<HomePage stats={stats} />} />
          <Route
            path="/:subjectSlug/sessions"
            element={
              <SessionsPage
                sessions={sessions}
                activeSessionId={activeSessionId}
                onNewSession={handleNewSession}
              />
            }
          />
          <Route
            path="/:subjectSlug/saved-papers"
            element={<SavedPapersPage stats={stats} />}
          />
          <Route
            path="/:subjectSlug/savedpapers"
            element={<SavedPapersPage stats={stats} />}
          />
          <Route
            path="/:subjectSlug/batch"
            element={
              <BatchExamPage
                difficulty={difficulty}
                activeSessionId={activeSessionId}
                onStatsUpdate={setStats}
                onSessionsUpdate={setSessions}
              />
            }
          />
          <Route
            path="/:subjectSlug/:topicId"
            element={
              <PracticePage
                difficulty={difficulty}
                onSelectDifficulty={handleSelectDifficulty}
                questionData={questionData}
                isGenerating={isGenerating}
                error={error}
                onStartTopic={handleStartTopic}
                onSkipQuestion={handleSkipQuestion}
                onNextQuestion={handleNextQuestionAfterAttempt}
                onStopGenerating={handleStopGenerating}
                onQuestionAnswered={handleQuestionAnswered}
                onStatsUpdate={setStats}
                onSessionsUpdate={setSessions}
              />
            }
          />
          <Route
            path="/:subjectSlug"
            element={
              <SubjectTopicsPage
                difficulty={difficulty}
                onSelectDifficulty={setDifficulty}
                stats={stats}
                onResetStats={handleResetStats}
              />
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
