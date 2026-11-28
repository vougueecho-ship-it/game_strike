import React from 'react';

/** Safe http(s) URLs only — chat support often sends game/player links. */
const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;

function trimTrailingUrlPunctuation(url: string) {
  return url.replace(/[),.;:!?]+$/, '');
}

function linkifyLine(line: string, lineKey: string) {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let matchIndex = 0;

  for (const match of line.matchAll(URL_PATTERN)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const url = trimTrailingUrlPunctuation(raw);
    const trimLen = raw.length - url.length;

    if (start > last) {
      nodes.push(line.slice(last, start));
    }
    nodes.push(
      <a
        key={`${lineKey}-${start}-${matchIndex}`}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="chat-inline-link"
        onClick={(e) => e.stopPropagation()}
      >
        {url}
      </a>
    );
    last = start + url.length + trimLen;
    matchIndex += 1;
  }

  if (last < line.length) {
    nodes.push(line.slice(last));
  }

  if (!nodes.length) return line;
  return <>{nodes}</>;
}

export function ChatMessageText({ text }: { text: string }) {
  const lines = String(text || '').split('\n');
  return (
    <span className="chat-message-text">
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <br /> : null}
          {linkifyLine(line, `l${i}`)}
        </React.Fragment>
      ))}
    </span>
  );
}