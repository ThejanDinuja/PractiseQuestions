import React, { useEffect, useMemo } from "react";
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
}) {
  const { subjectSlug, topicId } = useParams();
  const navigate = useNavigate();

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
    if (subject && topic) {
      onStartTopic(subject.code, topic);
    }
  }, [subject?.code, topic?.id, onStartTopic]);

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
      onSelectDifficulty={onSelectDifficulty}
      questionData={questionData}
      isGenerating={isGenerating}
      error={error}
      onSkipQuestion={onSkipQuestion}
      onNextQuestion={onNextQuestion}
      onQuestionAnswered={onQuestionAnswered}
      onChangeTopic={() => navigate(`/${subject.slug}`)}
      onStatsUpdate={onStatsUpdate}
      onSessionsUpdate={onSessionsUpdate}
    />
  );
}
