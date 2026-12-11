import React from "react";
import { BookOpen, ArrowRight, RotateCcw } from "lucide-react";
import { SYLLABI } from "../syllabus";

const DIFFICULTIES = [
  { id: "mixed", label: "Mixed" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
];

export default function TopicGrid({
  selectedSubject,
  onSelectSubject,
  difficulty,
  onSelectDifficulty,
  onSelectTopic,
  stats,
  onResetStats,
}) {
  const subject = SYLLABI[selectedSubject];
  const currentStats = stats[selectedSubject] || {
    attempted: 0,
    correct: 0,
    marks_earned: 0,
    marks_possible: 0,
  };

  const accuracy =
    currentStats.marks_possible > 0
      ? Math.round((currentStats.marks_earned / currentStats.marks_possible) * 100)
      : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex flex-wrap gap-2">
          {Object.values(SYLLABI).map((subj) => {
            const active = subj.code === selectedSubject;
            return (
              <button
                key={subj.code}
                onClick={() => onSelectSubject(subj.code)}
                className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900"
                }`}
              >
                {subj.name}{" "}
                <span className={active ? "text-slate-300" : "text-slate-400"}>
                  ({subj.code})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
          <span className="text-xs font-medium text-slate-500 px-2">Difficulty:</span>
          {DIFFICULTIES.map((d) => (
            <button
              key={d.id}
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
            {subject.name} ({subject.code}) Syllabus Topics
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Select a topic below to generate Extended-tier exam questions.
          </p>
        </div>

        <div className="flex items-center gap-4 bg-slate-50 px-4 py-3 rounded-xl border border-slate-200/80">
          <div className="text-center">
            <div className="text-lg font-bold text-slate-900">{currentStats.attempted}</div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Attempted</div>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div className="text-center">
            <div className="text-lg font-bold text-emerald-600">{currentStats.correct}</div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Full Marks</div>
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
              onClick={() => onResetStats(selectedSubject)}
              title="Reset score for this subject"
              className="ml-1 p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-white transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {subject.topics.map((topic, index) => (
          <button
            key={topic.id}
            onClick={() => onSelectTopic(topic)}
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
          </button>
        ))}
      </div>
    </div>
  );
}
