import { describe, expect, it } from 'vitest';
import {
  looksLikeMarkdown,
  normalizeEditorMarkdown,
  stripMarkdown,
} from '../markdown';

describe('stripMarkdown', () => {
  it('strips headings, emphasis, lists, links, and inline code for card previews', () => {
    const input = [
      '# Welcome to Cortix',
      '',
      'In **Cortix**, every note is an *object* with `typed` fields.',
      '- [x] Support ~~legacy~~ rich editing',
      '- Visit [Docs](https://cortix.app/docs)',
      '> Everything is an object.',
    ].join('\n');

    expect(stripMarkdown(input)).toBe(
      'Welcome to Cortix In Cortix, every note is an object with typed fields. Support legacy rich editing Visit Docs Everything is an object.',
    );
  });

  it('cleans GFM tables and code fences', () => {
    const input = [
      '| Name | Role |',
      '| --- | --- |',
      '| Alice | Author |',
      '',
      '```ts',
      'const x = 1;',
      '```',
    ].join('\n');

    expect(stripMarkdown(input)).toBe('Name · Role Alice · Author const x = 1;');
  });

  it('returns empty string for empty input', () => {
    expect(stripMarkdown('')).toBe('');
  });
});

describe('looksLikeMarkdown', () => {
  it('detects headings, lists, task lists, bold, links, and tables', () => {
    expect(looksLikeMarkdown('# Title\n\nParagraph')).toBe(true);
    expect(looksLikeMarkdown('- item 1\n- item 2')).toBe(true);
    expect(looksLikeMarkdown('- [ ] todo item')).toBe(true);
    expect(looksLikeMarkdown('- [/] in progress item')).toBe(true);
    expect(stripMarkdown('- [/] Drafting outline')).toBe('Drafting outline');
    expect(looksLikeMarkdown('1. first\n2. second')).toBe(true);
    expect(looksLikeMarkdown('Check **bold** text')).toBe(true);
    expect(looksLikeMarkdown('See [Cortix](https://cortix.app)')).toBe(true);
    expect(looksLikeMarkdown('| A | B |\n| --- | --- |\n| 1 | 2 |')).toBe(true);
    expect(looksLikeMarkdown('> A quote')).toBe(true);
    expect(looksLikeMarkdown('![Diagram](attachments/20260417-diagram.png)')).toBe(true);
  });

  it('returns false for plain prose and bare URLs', () => {
    expect(looksLikeMarkdown('Hello world, just a normal sentence.')).toBe(false);
    expect(looksLikeMarkdown('https://example.com/article')).toBe(false);
    expect(looksLikeMarkdown('')).toBe(false);
  });
});

describe('normalizeEditorMarkdown', () => {
  it('normalizes empty docs and nbsp placeholders to empty string', () => {
    expect(normalizeEditorMarkdown('')).toBe('');
    expect(normalizeEditorMarkdown('&nbsp;')).toBe('');
    expect(normalizeEditorMarkdown('  \n\n  ')).toBe('');
  });

  it('strips trailing blank lines while preserving internal markdown', () => {
    expect(normalizeEditorMarkdown('# Heading\n\nBody text\n\n')).toBe(
      '# Heading\n\nBody text',
    );
  });

  it('unescapes standalone &amp; in prose while preserving code blocks and escaped entities', () => {
    const input = [
      'Filter &amp; Sort with R&amp;D',
      'Keep `&amp;` in inline code and literal &amp;lt;tag&amp;gt;.',
      '```html',
      '<span>&amp;</span>',
      '```',
    ].join('\n');

    expect(normalizeEditorMarkdown(input)).toBe(
      [
        'Filter & Sort with R&D',
        'Keep `&amp;` in inline code and literal &amp;lt;tag&amp;gt;.',
        '```html',
        '<span>&amp;</span>',
        '```',
      ].join('\n'),
    );
  });
});
