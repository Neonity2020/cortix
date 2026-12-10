import { formatUrlDisplay, normalizeUrl } from './utils';

export type NoteTextSegment =
  | { type: 'text'; text: string }
  | { type: 'link'; label: string; href: string; raw: string };

export interface NoteLinkItem {
  label: string;
  href: string;
  raw: string;
}

const COMBINED_LINK_RE =
  /\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"'\u4E00-\u9FFF\u3000-\u303F\uFF00-\uFFEF]+)|(www\.[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+[^\s<>"'\u4E00-\u9FFF\u3000-\u303F\uFF00-\uFFEF]*)/g;

const SIMPLE_TRAILING_PUNCT = new Set([
  '.',
  ',',
  ';',
  ':',
  '!',
  '?',
  "'",
  '"',
  '。',
  '，',
  '；',
  '：',
  '！',
  '？',
  '）',
  '】',
  '》',
  '」',
  '』',
  '、',
]);

function countChar(str: string, ch: string): number {
  let count = 0;
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === ch) count += 1;
  }
  return count;
}

function trimTrailingPunctuation(candidate: string): { clean: string; trailing: string } {
  let end = candidate.length;
  while (end > 0) {
    const ch = candidate[end - 1]!;
    if (SIMPLE_TRAILING_PUNCT.has(ch)) {
      end -= 1;
      continue;
    }
    if (ch === ')') {
      const slice = candidate.slice(0, end);
      if (countChar(slice, ')') > countChar(slice, '(')) {
        end -= 1;
        continue;
      }
    }
    if (ch === ']') {
      const slice = candidate.slice(0, end);
      if (countChar(slice, ']') > countChar(slice, '[')) {
        end -= 1;
        continue;
      }
    }
    break;
  }
  return {
    clean: candidate.slice(0, end),
    trailing: candidate.slice(end),
  };
}

/**
 * Splits note body text into plain-text and validated clickable link segments.
 * Supports Markdown links `[label](url)`, explicit `http(s)://...`, and bare `www.<domain>...`.
 */
export function parseNoteLinks(text: string): NoteTextSegment[] {
  if (!text) return [];

  const segments: NoteTextSegment[] = [];
  const appendText = (chunk: string) => {
    if (!chunk) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.type === 'text') {
      prev.text += chunk;
    } else {
      segments.push({ type: 'text', text: chunk });
    }
  };

  let lastIndex = 0;
  COMBINED_LINK_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = COMBINED_LINK_RE.exec(text)) !== null) {
    const start = match.index;
    const fullMatch = match[0];

    if (start > lastIndex) {
      appendText(text.slice(lastIndex, start));
    }

    const mdLabel = match[1];
    const mdRawUrl = match[2];
    const httpOrWww = match[3] ?? match[4];

    if (mdLabel !== undefined && mdRawUrl !== undefined) {
      const isMarkdownImage = start > 0 && text[start - 1] === '!';
      const normalized = isMarkdownImage ? null : normalizeUrl(mdRawUrl);
      if (normalized) {
        segments.push({
          type: 'link',
          label: mdLabel,
          href: normalized,
          raw: fullMatch,
        });
      } else {
        appendText(fullMatch);
      }
    } else if (httpOrWww !== undefined) {
      const { clean, trailing } = trimTrailingPunctuation(httpOrWww);
      const normalized = clean ? normalizeUrl(clean) : null;
      if (normalized) {
        segments.push({
          type: 'link',
          label: formatUrlDisplay(normalized),
          href: normalized,
          raw: clean,
        });
        appendText(trailing);
      } else {
        appendText(fullMatch);
      }
    }

    lastIndex = start + fullMatch.length;
  }

  if (lastIndex < text.length) {
    appendText(text.slice(lastIndex));
  }

  return segments;
}

/**
 * Extracts deduplicated detected links (by normalized `href`) in first-seen order.
 */
export function extractUniqueNoteLinks(text: string): NoteLinkItem[] {
  const seen = new Set<string>();
  const items: NoteLinkItem[] = [];
  for (const seg of parseNoteLinks(text)) {
    if (seg.type !== 'link') continue;
    if (seen.has(seg.href)) continue;
    seen.add(seg.href);
    items.push({
      label: seg.label,
      href: seg.href,
      raw: seg.raw,
    });
  }
  return items;
}
