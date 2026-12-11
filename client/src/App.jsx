import React, { useState, useEffect, useCallback } from "react";
import { GraduationCap } from "lucide-react";
import { SYLLABI } from "./syllabus";
import TopicGrid from "./components/TopicGrid";
import QuestionCard from "./components/QuestionCard";

export default function App() {
  const [selectedSubject, setSelectedSubject] = useState("0580");
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [difficulty, setDifficulty] = useState("mixed");

  const [questionData, setQuestionData] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");

  const [stats, setStats] = useState({});

  useEffect(() => {
    fetch("/api/stats")
      .then((res) => res.json())
      .then((data) => {
        if (data.stats) setStats(data.stats);
      })
      .catch((err) => console.error("Failed to fetch stats:", err));
  }, []);

  const fetchQuestion = useCallback(
    async (subjectCode, topicObj, diffLevel) => {
      setIsGenerating(true);
      setError("");
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subjectCode,
            topicId: topicObj.id,
            difficulty: diffLevel,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to generate question.");
        setQuestionData(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setIsGenerating(false);
      }
    },
    []
  );

  const handleSelectTopic = (topic) => {
    setSelectedTopic(topic);
    fetchQuestion(selectedSubject, topic, difficulty);
  };

  const handleDifficultyChange = (newDiff) => {
    setDifficulty(newDiff);
    if (selectedTopic) {
      fetchQuestion(selectedSubject, selectedTopic, newDiff);
    }
  };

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

  const activeSubjectStats = stats[selectedSubject] || {
    attempted: 0,
    correct: 0,
    marks_earned: 0,
    marks_possible: 0,
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <button
            onClick={() => setSelectedTopic(null)}
            className="flex items-center gap-2.5 text-left"
          >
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
          </button>

          <div className="flex items-center gap-3 text-xs sm:text-sm bg-slate-100 px-3.5 py-1.5 rounded-full font-semibold text-slate-700">
            <span>{SYLLABI[selectedSubject].name}</span>
            <span className="text-slate-300">|</span>
            <span className="text-indigo-700">
              {activeSubjectStats.marks_earned}/{activeSubjectStats.marks_possible} marks
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {!selectedTopic ? (
          <TopicGrid
            selectedSubject={selectedSubject}
            onSelectSubject={setSelectedSubject}
            difficulty={difficulty}
            onSelectDifficulty={setDifficulty}
            onSelectTopic={handleSelectTopic}
            stats={stats}
            onResetStats={handleResetStats}
          />
        ) : (
          <QuestionCard
            subject={SYLLABI[selectedSubject]}
            topic={selectedTopic}
            difficulty={difficulty}
            onSelectDifficulty={handleDifficultyChange}
            questionData={questionData}
            isGenerating={isGenerating}
            error={error}
            onNextQuestion={() =>
              fetchQuestion(selectedSubject, selectedTopic, difficulty)
            }
            onChangeTopic={() => {
              setSelectedTopic(null);
              setQuestionData(null);
            }}
            onStatsUpdate={setStats}
          />
        )}
      </main>
    </div>
  );
}
