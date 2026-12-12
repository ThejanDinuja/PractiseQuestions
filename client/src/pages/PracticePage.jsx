import React, { useEffect, useMemo, useState, useCallback } from "react";
import { useParams, useNavigate, Navigate } from "react-router-dom";
import { getSubjectBySlug } from "../syllabus";
import QuestionCard from "../components/QuestionCard";

export default function PracticePage({
  difficulty,
  onSelectDifficulty,
  questionData,
  isGenerating,
  error,
  onStartTopic,
  onSkipQuestion,
  onNextQuestion,
  onQuestionAnswered,
  onStatsUpdate,
  onSessionsUpdate,
  sessionId = null,
}) {
  const { subjectSlug, topicId } = useParams();
  const navigate = useNavigate();

  const [questionCount, setQuestionCount] = useState(1);
  const [batchQuestions, setBatchQuestions] = useState([]);
  const [batchGenerating, setBatchGenerating] = useState(false);
  const [batchError, setBatchError] = useState("");

  const subject = getSubjectBySlug(subjectSlug);
  const topic = useMemo(() => {
    if (!subject) return null;
    if (topicId === "mixed-questions") {
      return {
        id: "mixed-questions",
        name: "Mixed Questions",
        description: `Questions from any topic in ${subject.name} (${subject.code})`,
      };
    }
    return subject.topics.find((t) => t.id === topicId) || null;
  }, [subject, topicId]);

  useEffect(() => {
    setBatchQuestions([]);
    setBatchError("");
    if (subject && topic) {
      onStartTopic(subject.code, topic);
    }
  }, [subject?.code, topic?.id, onStartTopic]);

  const handleGenerateBatch = useCallback(
    async (count) => {
      if (!subject || !topic) return;
      const safeCount = Math.min(5, Math.max(1, Number(count) || 1));

      if (safeCount === 1) {
        setBatchQuestions([]);
        setBatchError("");
        if (onSkipQuestion) {
          onSkipQuestion();
        }
        return;
      }

      setBatchGenerating(true);
      setBatchError("");
      try {
        const res = await fetch("/api/generate-batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subjectCode: subject.code,
            topicId: topic.id,
            difficulty,
            sessionId,
            count: safeCount,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (Array.isArray(data.partialQuestions) && data.partialQuestions.length > 0) {
            setBatchQuestions(data.partialQuestions);
          }
          throw new Error(data.error || "Failed to generate question batch.");
        }
        setBatchQuestions(Array.isArray(data.questions) ? data.questions : []);
        if (data.sessions && onSessionsUpdate) {
          onSessionsUpdate(data.sessions);
        }
      } catch (err) {
        setBatchError(err.message);
      } finally {
        setBatchGenerating(false);
      }
    },
    [subject, topic, difficulty, sessionId, onSkipQuestion, onSessionsUpdate]
  );

  if (!subject) {
    return <Navigate to="/" replace />;
  }
  if (!topic) {
    return <Navigate to={`/${subject.slug}`} replace />;
  }

  return (
    <QuestionCard
      subject={subject}
      topic={topic}
      difficulty={difficulty}
      onSelectDifficulty={(lvl) => {
        setBatchQuestions([]);
        setBatchError("");
        onSelectDifficulty(lvl);
      }}
      questionCount={questionCount}
      onChangeQuestionCount={setQuestionCount}
      onGenerateBatch={handleGenerateBatch}
      batchQuestions={batchQuestions}
      questionData={questionData}
      isGenerating={isGenerating || batchGenerating}
      error={batchError || error}
      onSkipQuestion={() => {
        setBatchQuestions([]);
        setBatchError("");
        if (onSkipQuestion) onSkipQuestion();
      }}
      onNextQuestion={() => {
        setBatchQuestions([]);
        setBatchError("");
        if (onNextQuestion) onNextQuestion();
      }}
      onQuestionAnswered={onQuestionAnswered}
      onChangeTopic={() => navigate(`/${subject.slug}`)}
      onStatsUpdate={onStatsUpdate}
      onSessionsUpdate={onSessionsUpdate}
    />
  );
}
