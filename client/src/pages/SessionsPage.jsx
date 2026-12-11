import React from "react";
import { useParams, useNavigate, Navigate } from "react-router-dom";
import { getSubjectBySlug } from "../syllabus";
import SessionReview from "../components/SessionReview";

export default function SessionsPage({
  sessions,
  activeSessionId,
  onNewSession,
}) {
  const { subjectSlug } = useParams();
  const navigate = useNavigate();
  const subject = getSubjectBySlug(subjectSlug);

  if (!subject) {
    return <Navigate to="/" replace />;
  }

  return (
    <SessionReview
      subject={subject}
      sessions={sessions}
      activeSessionId={activeSessionId}
      onNewSession={onNewSession}
      onBack={() => navigate(`/${subject.slug}`)}
    />
  );
}
