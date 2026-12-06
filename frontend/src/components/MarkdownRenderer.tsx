import React from 'react';

interface Props {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  // Split inline code, bold, and [EV-...] / [DOC-...] citation tokens cleanly
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[(?:EV|DOC|TOOL)-[A-Z0-9_-]+\])/gi);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-900/90 text-teal-300 font-mono text-[11px] border border-teal-500/20">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (/^\[(?:EV|DOC|TOOL)-[A-Z0-9_-]+\]$/i.test(part)) {
      return (
        <span
          key={idx}
          className="inline-block px-1.5 py-0.2 mx-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-400/30 font-mono text-[10px]"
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
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-200 font-sans">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;

        if (trimmed.startsWith('### ')) {
          return (
            <h3 key={i} className="text-sm font-bold text-teal-300 pt-1">
              {renderInline(trimmed.slice(4))}
            </h3>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h2 key={i} className="text-sm font-bold text-white pt-1">
              {renderInline(trimmed.slice(3))}
            </h2>
          );
        }
        if (trimmed.startsWith('> ')) {
          return (
            <div key={i} className="pl-3 border-l-2 border-amber-400/70 text-amber-200/95 bg-amber-500/10 py-1.5 pr-2 rounded-r text-[11px]">
              {renderInline(trimmed.slice(2))}
            </div>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="text-teal-300 mt-0.5">•</span>
              <div className="flex-1">{renderInline(trimmed.slice(2))}</div>
            </div>
          );
        }
        return <p key={i}>{renderInline(trimmed)}</p>;
      })}
    </div>
  );
};
