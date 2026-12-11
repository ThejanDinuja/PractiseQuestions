import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen } from "lucide-react";
import { SYLLABI } from "../syllabus";

export default function HomePage({ stats = {} }) {
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600">
          <BookOpen className="w-4 h-4" />
          Cambridge IGCSE • Extended Tier
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          Choose a Subject to Revise
        </h2>
        <p className="text-sm sm:text-base text-slate-500 max-w-2xl">
          Practice exam-style Extended questions with step-by-step Cambridge examiner
          marking, concept explanations, and session-by-session score tracking.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {Object.values(SYLLABI).map((subj) => {
          const s = stats[subj.code] || {
            attempted: 0,
            correct: 0,
            marks_earned: 0,
            marks_possible: 0,
          };
          const pct =
            s.marks_possible > 0 ? Math.round((s.marks_earned / s.marks_possible) * 100) : 0;

          return (
            <Link
              key={subj.code}
              to={`/${subj.slug}`}
              className="group bg-white rounded-2xl border border-slate-200 p-6 hover:border-indigo-400 hover:shadow-md transition-all flex flex-col justify-between gap-6"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                    Syllabus {subj.code}
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                  {subj.name}
                </h3>
                <p className="text-xs text-slate-500">{subj.tier}</p>
                <p className="text-xs text-slate-500 pt-1">
                  {subj.topics.length} official syllabus topics
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">{s.attempted} attempted</span>
                <span className="font-bold text-indigo-600">
                  {s.marks_earned}/{s.marks_possible} marks ({pct}%)
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
