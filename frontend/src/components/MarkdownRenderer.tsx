import React from 'react';

interface Props {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[(?:EV|DOC|TOOL)-[A-Z0-9_-]+\])/gi);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-subtle text-ink-1 font-mono text-xs border border-border"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-ink-1">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (/^\[(?:EV|DOC|TOOL)-[A-Z0-9_-]+\]$/i.test(part)) {
      return (
        <span
          key={idx}
          className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-accent-tint text-accent border border-[#C7D7EB] font-mono text-xs"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MarkdownRenderer: React.FC<Props> = ({ content }) => {
  const lines = (content || '').split('\n');

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-ink-1 font-sans">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;

        if (trimmed.startsWith('### ')) {
          return (
            <h3 key={i} className="text-sm font-semibold text-ink-1 pt-1">
              {renderInline(trimmed.slice(4))}
            </h3>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h2 key={i} className="text-base font-semibold text-ink-1 pt-1">
              {renderInline(trimmed.slice(3))}
            </h2>
          );
        }
        if (trimmed.startsWith('> ')) {
          return (
            <div
              key={i}
              className="pl-3 border-l-2 border-semantic-warning text-ink-1 bg-semantic-warning-bg py-1.5 pr-2 rounded-r text-xs"
            >
              {renderInline(trimmed.slice(2))}
            </div>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="text-accent mt-0.5" aria-hidden="true">
                •
              </span>
              <div className="flex-1">{renderInline(trimmed.slice(2))}</div>
            </div>
          );
        }
        return <p key={i}>{renderInline(trimmed)}</p>;
      })}
    </div>
  );
};
