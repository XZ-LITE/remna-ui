import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface ReleaseNotesViewProps {
  markdown: string;
  onOpenLink?: (url: string) => void;
}

function renderInline(text: string, onOpenLink?: (url: string) => void): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Match markdown links [text](https://...), bold **text**, or inline code `code`
  const tokenRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[1] && match[2]) {
      const url = match[2];
      nodes.push(
        <a
          key={key++}
          href={url}
          className="release-notes-link"
          onClick={(e) => {
            e.preventDefault();
            onOpenLink?.(url);
          }}
        >
          {match[1]}
        </a>
      );
    } else if (match[3]) {
      nodes.push(
        <strong key={key++} className="release-notes-bold">
          {match[3]}
        </strong>
      );
    } else if (match[4]) {
      nodes.push(
        <code key={key++} className="release-notes-code">
          {match[4]}
        </code>
      );
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export const ReleaseNotesView: React.FC<ReleaseNotesViewProps> = ({ markdown, onOpenLink }) => {
  const [expanded, setExpanded] = useState(false);

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const isLong = lines.length > 10 || markdown.length > 480;

  const elements: React.ReactNode[] = [];
  let listItems: React.ReactNode[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`ul-${blockKey++}`} className="release-notes-list">
          {listItems}
        </ul>
      );
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    if (trimmed.startsWith("### ")) {
      flushList();
      elements.push(
        <h4 key={`h4-${blockKey++}`} className="release-notes-h4">
          {renderInline(trimmed.slice(4), onOpenLink)}
        </h4>
      );
      continue;
    }

    if (trimmed.startsWith("## ")) {
      flushList();
      elements.push(
        <h3 key={`h3-${blockKey++}`} className="release-notes-h3">
          {renderInline(trimmed.slice(3), onOpenLink)}
        </h3>
      );
      continue;
    }

    if (trimmed.startsWith("# ")) {
      flushList();
      elements.push(
        <h3 key={`h3-${blockKey++}`} className="release-notes-h3">
          {renderInline(trimmed.slice(2), onOpenLink)}
        </h3>
      );
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      listItems.push(
        <li key={`li-${blockKey++}`} className="release-notes-li">
          {renderInline(trimmed.slice(2), onOpenLink)}
        </li>
      );
      continue;
    }

    flushList();
    elements.push(
      <p key={`p-${blockKey++}`} className="release-notes-p">
        {renderInline(trimmed, onOpenLink)}
      </p>
    );
  }
  flushList();

  return (
    <div className="update-notes-shell">
      <div className={`update-notes-body ${isLong && !expanded ? "collapsed" : "expanded"}`}>
        {elements}
        {isLong && !expanded && <div className="update-notes-fade" />}
      </div>
      {isLong && (
        <button
          type="button"
          className="update-notes-toggle"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? (
            <>
              <ChevronUp size={13} />
              <span>Свернуть список изменений</span>
            </>
          ) : (
            <>
              <ChevronDown size={13} />
              <span>Показать весь список изменений</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
