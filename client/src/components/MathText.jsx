import React, { useMemo } from "react";
import katex from "katex";

function renderMath(tex, displayMode, escapeHtml) {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
    });
  } catch {
    return escapeHtml(tex);
  }
}

export default function MathText({ text, className = "" }) {
  const renderedHtml = useMemo(() => {
    if (!text) return "";

    const escapeHtml = (str) =>
      str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

    // Matches, in order: $$...$$, \[...\], $...$, \(...\)
    const tokens = String(text).split(
      /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\))/g
    );

    return tokens
      .map((token) => {
        if (token.startsWith("$$") && token.endsWith("$$")) {
          return renderMath(token.slice(2, -2), true, escapeHtml);
        }
        if (token.startsWith("\\[") && token.endsWith("\\]")) {
          return renderMath(token.slice(2, -2), true, escapeHtml);
        }
        if (token.startsWith("$") && token.endsWith("$")) {
          return renderMath(token.slice(1, -1), false, escapeHtml);
        }
        if (token.startsWith("\\(") && token.endsWith("\\)")) {
          return renderMath(token.slice(2, -2), false, escapeHtml);
        }
        return escapeHtml(token).replace(/\n/g, "<br />");
      })
      .join("");
  }, [text]);

  return (
    <span
      className={`leading-relaxed ${className}`}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
}