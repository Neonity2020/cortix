import { describe, expect, it } from 'vitest';
import {
  attachmentKindForFile,
  buildAttachmentFilename,
  deriveImageAltText,
  extensionForImageMime,
  extractAttachmentFilename,
  isAttachmentLink,
  isBase64ImageDataUrl,
  isPdfAttachmentFilename,
  mimeTypeForAttachmentFilename,
  normalizeAttachmentPath,
  parseBase64ImageDataUrl,
} from '../attachments';

describe('attachments helpers', () => {
  it('validates and normalizes safe attachment relative links', () => {
    expect(normalizeAttachmentPath('attachments/20260417-photo-abc123.png')).toBe(
      'attachments/20260417-photo-abc123.png',
    );
    expect(normalizeAttachmentPath('./attachments/shot.webp')).toBe('attachments/shot.webp');
    expect(normalizeAttachmentPath('/attachments/shot.jpg')).toBe('attachments/shot.jpg');
    expect(isAttachmentLink('attachments/diagram_1.svg')).toBe(true);
    expect(extractAttachmentFilename('./attachments/diagram_1.svg')).toBe('diagram_1.svg');
  });

  it('rejects path traversal, nested directories, external URLs, and data URIs', () => {
    expect(normalizeAttachmentPath('attachments/../secret.png')).toBeNull();
    expect(normalizeAttachmentPath('attachments/sub/dir.png')).toBeNull();
    expect(normalizeAttachmentPath('attachments/foo\\bar.png')).toBeNull();
    expect(normalizeAttachmentPath('https://example.com/a.png')).toBeNull();
    expect(normalizeAttachmentPath('data:image/png;base64,AAAA')).toBeNull();
    expect(isAttachmentLink('attachments/.hidden')).toBe(false);
    expect(isAttachmentLink('attachments/')).toBe(false);
  });

  it('builds collision-free, filesystem-safe attachment filenames', () => {
    const fixedDate = new Date(2026, 3, 17, 9, 5, 42);
    expect(
      buildAttachmentFilename({
        originalName: 'My Screenshot (1).PNG',
        mimeType: 'image/png',
        id: '01JQABCD1234EFGH',
        now: fixedDate,
      }),
    ).toBe('20260417-090542-my-screenshot-1-1234efgh.png');

    expect(
      buildAttachmentFilename({
        originalName: '截图.jpeg',
        mimeType: 'image/jpeg',
        id: '01JQABCD9999ZZZZ',
        now: fixedDate,
      }),
    ).toBe('20260417-090542-image-9999zzzz.jpg');
  });

  it('resolves extensions and MIME types accurately', () => {
    expect(extensionForImageMime('image/webp')).toBe('webp');
    expect(extensionForImageMime('image/svg+xml; charset=utf-8')).toBe('svg');
    expect(extensionForImageMime('application/octet-stream', 'photo.jpeg')).toBe('jpg');
    expect(mimeTypeForAttachmentFilename('a.png')).toBe('image/png');
    expect(mimeTypeForAttachmentFilename('a.webp')).toBe('image/webp');
    expect(extensionForImageMime('application/pdf')).toBe('pdf');
    expect(mimeTypeForAttachmentFilename('a.pdf')).toBe('application/pdf');
  });

  it('classifies image and PDF attachment files, rejecting everything else', () => {
    expect(attachmentKindForFile('photo.png', 'image/png')).toBe('image');
    expect(attachmentKindForFile('paper.pdf', 'application/pdf')).toBe('pdf');
    // Extension fallback when the MIME type is generic/missing
    expect(attachmentKindForFile('paper.PDF', 'application/octet-stream')).toBe('pdf');
    expect(attachmentKindForFile('scan.jpg', '')).toBe('image');
    expect(attachmentKindForFile('notes.txt', 'text/plain')).toBeNull();
    expect(attachmentKindForFile('archive.zip', 'application/zip')).toBeNull();
    expect(isPdfAttachmentFilename('paper.pdf')).toBe(true);
    expect(isPdfAttachmentFilename('photo.png')).toBe(false);

    const fixedDate = new Date(2026, 3, 17, 9, 5, 42);
    expect(
      buildAttachmentFilename({
        originalName: 'My Paper.pdf',
        mimeType: 'application/pdf',
        id: '01JQABCD1234EFGH',
        now: fixedDate,
      }),
    ).toBe('20260417-090542-my-paper-1234efgh.pdf');

    expect(
      buildAttachmentFilename({
        originalName: '电子书.pdf',
        mimeType: 'application/pdf',
        id: '01JQABCD8888YYYY',
        now: fixedDate,
      }),
    ).toBe('20260417-090542-document-8888yyyy.pdf');
  });

  it('detects and decodes base64 image data URIs into raw bytes', () => {
    // 1x1 transparent PNG
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(isBase64ImageDataUrl(tinyPng)).toBe(true);
    expect(isBase64ImageDataUrl('attachments/a.png')).toBe(false);
    expect(isBase64ImageDataUrl('https://example.com/a.png')).toBe(false);

    const parsed = parseBase64ImageDataUrl(tinyPng);
    expect(parsed).not.toBeNull();
    expect(parsed!.mimeType).toBe('image/png');
    // PNG magic header bytes: 0x89 0x50 0x4E 0x47
    expect(Array.from(parsed!.bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('derives clean alt labels from filenames', () => {
    expect(deriveImageAltText('architecture-diagram.png')).toBe('architecture-diagram');
    expect(deriveImageAltText('截图 [2026].jpg')).toBe('截图 2026');
    expect(deriveImageAltText(undefined)).toBe('image');
  });
});
