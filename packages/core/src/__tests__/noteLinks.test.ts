import { describe, expect, it } from 'vitest';
import { extractUniqueNoteLinks, parseNoteLinks } from '../noteLinks';

describe('noteLinks', () => {
  it('detects https, http, and bare www links cleanly', () => {
    const input = 'Visit https://capacities.io, http://localhost:5173 or www.github.com/Neonity2020/cortix.';
    const links = extractUniqueNoteLinks(input);
    expect(links.map((l) => l.href)).toEqual([
      'https://capacities.io/',
      'http://localhost:5173/',
      'https://www.github.com/Neonity2020/cortix',
    ]);
  });

  it('supports Markdown links and keeps custom labels', () => {
    const segments = parseNoteLinks('Read [Kotlin Docs](https://kotlinlang.org/docs) today.');
    expect(segments).toEqual([
      { type: 'text', text: 'Read ' },
      {
        type: 'link',
        label: 'Kotlin Docs',
        href: 'https://kotlinlang.org/docs',
        raw: '[Kotlin Docs](https://kotlinlang.org/docs)',
      },
      { type: 'text', text: ' today.' },
    ]);
  });

  it('preserves balanced parentheses while trimming CJK and trailing punctuation', () => {
    const input = '参考 https://en.wikipedia.org/wiki/Kotlin_(programming_language)，以及 https://example.com。';
    const links = extractUniqueNoteLinks(input);
    expect(links.map((l) => l.href)).toEqual([
      'https://en.wikipedia.org/wiki/Kotlin_(programming_language)',
      'https://example.com/',
    ]);
  });

  it('rejects unsafe javascript and data schemes cleanly', () => {
    const input = 'Bad [click](javascript:alert(1)) or data:text/html,<script>';
    expect(extractUniqueNoteLinks(input)).toEqual([]);
    expect(parseNoteLinks(input)).toEqual([{ type: 'text', text: input }]);
  });

  it('deduplicates repeated URLs by normalized href in first-seen order', () => {
    const input = 'See https://example.com and again https://example.com/';
    const links = extractUniqueNoteLinks(input);
    expect(links).toHaveLength(1);
    expect(links[0]?.href).toBe('https://example.com/');
  });

  it('ignores Markdown image embeds when extracting clickable links', () => {
    const input =
      '![Shot](attachments/shot.png) and ![Remote](https://example.com/pic.png) plus [Site](https://example.com/docs)';
    const links = extractUniqueNoteLinks(input);
    expect(links.map((l) => l.href)).toEqual(['https://example.com/docs']);
  });
});
