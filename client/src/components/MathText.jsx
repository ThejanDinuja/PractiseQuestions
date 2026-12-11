import React, { useMemo } from "react";
import katex from "katex";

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

    const tokens = String(text).split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

    return tokens
      .map((token) => {
        if (token.startsWith("$$") && token.endsWith("$$")) {
          const tex = token.slice(2, -2).trim();
          try {
            return katex.renderToString(tex, {
              displayMode: true,
              throwOnError: false,
            });
          } catch {
            return escapeHtml(token);
          }
        }
        if (token.startsWith("$") && token.endsWith("$")) {
          const tex = token.slice(1, -1).trim();
          try {
            return katex.renderToString(tex, {
              displayMode: false,
              throwOnError: false,
            });
          } catch {
            return escapeHtml(token);
          }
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
