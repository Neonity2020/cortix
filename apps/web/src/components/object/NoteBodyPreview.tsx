import { ExternalLink } from 'lucide-react';
import { useMemo } from 'react';
import { parseNoteLinks } from '@cortix/core';

interface NoteBodyPreviewProps {
  text: string;
  emptyLabel: string;
}

export function NoteBodyPreview({ text, emptyLabel }: NoteBodyPreviewProps) {
  const segments = useMemo(() => parseNoteLinks(text), [text]);

  if (!text) {
    return <span className="text-[#A8A296]">{emptyLabel}</span>;
  }

  return (
    <div className="whitespace-pre-wrap break-words">
      {segments.map((seg, index) =>
        seg.type === 'text' ? (
          <span key={index}>{seg.text}</span>
        ) : (
          <a
            key={index}
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-sky-700 underline decoration-sky-400/70 underline-offset-2 hover:text-sky-800"
          >
            <span>{seg.label}</span>
            <ExternalLink size={12} className="inline shrink-0" />
          </a>
        ),
      )}
    </div>
  );
}
