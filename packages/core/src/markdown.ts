/**
 * Pure Markdown helpers shared across Cortix layers (cards, paste heuristics, normalization).
 */

/**
 * Strips common Markdown syntax into clean, readable plain text for compact previews
 * (such as Gallery card snippets).
 */
export function stripMarkdown(markdown: string): string {
  if (!markdown) return '';

  return markdown
    // Remove fenced code block markers while preserving inner text
    .replace(/^```[^\n]*\n?/gm, '')
    .replace(/^```\s*$/gm, '')
    // Replace images with alt text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    // Replace links with label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Remove heading markers
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // Remove blockquote markers
    .replace(/^\s{0,3}>\s?/gm, '')
    // Convert task list items (todo, in-progress, done) to clean text
    .replace(/^\s*[-*+]\s+\[[ xX/]\]\s+/gm, '')
    // Remove unordered list markers
    .replace(/^\s*[-*+]\s+/gm, '')
    // Remove ordered list markers
    .replace(/^\s*\d+[.)]\s+/gm, '')
    // Remove horizontal rules
    .replace(/^\s*(?:---+|\*\*\*+|___+)\s*$/gm, '')
    // Remove table divider rows (| --- | --- |)
    .replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm, '')
    // Clean table pipes into spaces
    .replace(/^\s*\|\s*/gm, '')
    .replace(/\s*\|\s*$/gm, '')
    .replace(/\s*\|\s*/g, ' · ')
    // Unwrap inline formatting
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/(^|[^\w])\*([^*\n]+)\*(?!\w)/g, '$1$2')
    .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    // Unescape common backslash escapes
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1')
    // Decode common HTML entities produced by Markdown serializers
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    // Collapse excess whitespace/newlines
    .replace(/\n{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Heuristic to detect whether a plain-text clipboard payload contains Markdown syntax
 * worthy of rich parsing on paste. Avoids false positives on plain URLs or ordinary prose.
 */
export function looksLikeMarkdown(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // Don't hijack single bare URLs — Tiptap's Link linkOnPaste handles them natively.
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    return false;
  }

  return (
    /(?:^|\n)#{1,6}\s+\S/.test(trimmed) || // Headings
    /(?:^|\n)```[\s\S]*```/.test(trimmed) || // Fenced code block
    /(?:^|\n)\s*[-*+]\s+\[[ xX/]\]\s+\S/.test(trimmed) || // Task list
    /(?:^|\n)\s*[-*+]\s+\S/.test(trimmed) || // Bullet list
    /(?:^|\n)\s*\d+[.)]\s+\S/.test(trimmed) || // Ordered list
    /(?:^|\n)>\s+\S/.test(trimmed) || // Blockquote
    /(?:^|\n)(?:---+|\*\*\*+|___+)\s*(?:\n|$)/.test(trimmed) || // Horizontal rule
    /(?:^|\n)\|.+\|\n\|[\s:|-]+\|/.test(trimmed) || // GFM table
    /!\[[^\]\n]*\]\([^)\s]+(?:\s+"[^"]*")?\)/.test(trimmed) || // Markdown image
    /\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)/.test(trimmed) || // Markdown link
    /\*\*[^*\n]+\*\*/.test(trimmed) || // Bold
    /~~[^~\n]+~~/.test(trimmed) || // Strikethrough
    /`[^`\n]+`/.test(trimmed) // Inline code
  );
}

/**
 * Decodes standalone `&amp;` entities back to `&` outside fenced code blocks and
 * inline code spans so persisted Markdown stays clean and human-readable across
 * Web Source mode and Android, while preserving escaped HTML entities like `&amp;lt;`.
 */
function unescapeStandaloneAmpersands(markdown: string): string {
  // Split by fenced code blocks (``` ... ```) first
  const fenceParts = markdown.split(/(^```[^\n]*\n[\s\S]*?^```\s*$)/gm);
  return fenceParts
    .map((part, idx) => {
      // Odd indices are fenced code blocks — leave verbatim
      if (idx % 2 === 1) return part;
      // Split remaining text by inline code spans (`...`)
      const inlineParts = part.split(/(`[^`\n]+`)/g);
      return inlineParts
        .map((seg, segIdx) => {
          if (segIdx % 2 === 1) return seg;
          return seg.replace(/&amp;(?!#?\w+;)/g, '&');
        })
        .join('');
    })
    .join('');
}

/**
 * Normalizes serialized Markdown output from the editor so empty documents
 * never persist stray `&nbsp;` or trailing whitespace-only content, and
 * standalone `&amp;` entities in prose stay clean `&`.
 */
/**
 * CJK punctuation (fullwidth forms, CJK symbols, and common CJK-used
 * punctuation such as “”‘’·…—). Each character is a single UTF-16 code
 * unit, so masking preserves string length and offsets.
 */
const CJK_PUNCTUATION_RE =
  /[\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65\uFE30-\uFE4F\uFE50-\uFE6F\u00B7\u2026\u2014\u2018-\u201D]/g;

/**
 * Masks CJK punctuation as ordinary letters (`a`) for marked's
 * `emStrongMask` hook. CommonMark's flanking rules treat punctuation
 * before a closing delimiter as an opener when a letter follows, so
 * `**重点。**后续` (sentence punctuation directly against `**`, no space —
 * normal CJK typesetting) fails to render bold. Masking CJK punctuation
 * in the copy marked uses for delimiter matching restores emphasis
 * parsing there without mutating the stored Markdown or affecting
 * ASCII punctuation handling. Length-preserving: 1 char -> 1 char.
 */
export function maskCjkPunctuationForEmphasis(src: string): string {
  return src.replace(CJK_PUNCTUATION_RE, 'a');
}

export function normalizeEditorMarkdown(markdown: string): string {
  const cleaned = unescapeStandaloneAmpersands(
    markdown
      .replace(/\r\n/g, '\n')
      .replace(/(?:^|\n)(?:&nbsp;|\u00A0)+(?=\n|$)/g, '\n')
      .replace(/\n+$/, ''),
  );

  if (cleaned.trim() === '' || cleaned.trim() === '&nbsp;') {
    return '';
  }

  return cleaned;
}
