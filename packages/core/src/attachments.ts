/**
 * Pure attachment link, filename, and base64-interception helpers shared across Cortix.
 * Guarantees notes always reference attachments via clean relative Markdown links
 * (`attachments/<filename>`) rather than inline base64 data URIs.
 */

export const ATTACHMENT_LINK_PREFIX = 'attachments/';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MiB

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'application/pdf': 'pdf',
};

const EXTENSION_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
};

const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,179}$/;

export type AttachmentKind = 'image' | 'pdf';

/**
 * Classifies a candidate file as a supported attachment kind (`image` or
 * `pdf`) from its MIME type, falling back to its filename extension.
 * Returns null for anything else.
 */
export function attachmentKindForFile(name: string, mimeType: string): AttachmentKind | null {
  const mime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';

  const ext = /\.([a-zA-Z0-9]+)$/.exec(name.trim())?.[1]?.toLowerCase();
  if (ext && ext in EXTENSION_TO_MIME) {
    return EXTENSION_TO_MIME[ext] === 'application/pdf' ? 'pdf' : 'image';
  }
  return null;
}

/** Returns true when `name` carries a `.pdf` extension. */
export function isPdfAttachmentFilename(name: string): boolean {
  return /\.pdf$/i.test(name.trim());
}

/**
 * Validates and normalizes an attachment relative link such as
 * `attachments/foo.png` or `./attachments/foo.png` into `attachments/foo.png`.
 * Rejects path traversal (`..`), nested paths, or unsafe characters.
 */
export function normalizeAttachmentPath(src: string): string | null {
  const trimmed = src.trim();
  if (!trimmed) return null;

  let rest: string;
  if (trimmed.startsWith('./attachments/')) {
    rest = trimmed.slice('./attachments/'.length);
  } else if (trimmed.startsWith('/attachments/')) {
    rest = trimmed.slice('/attachments/'.length);
  } else if (trimmed.startsWith('attachments/')) {
    rest = trimmed.slice('attachments/'.length);
  } else {
    return null;
  }

  if (!rest || rest.includes('/') || rest.includes('\\') || rest.includes('..')) {
    return null;
  }

  if (!SAFE_FILENAME_RE.test(rest)) {
    return null;
  }

  return `${ATTACHMENT_LINK_PREFIX}${rest}`;
}

/**
 * Returns true if `src` is a valid Cortix relative attachment link.
 */
export function isAttachmentLink(src: string): boolean {
  return normalizeAttachmentPath(src) !== null;
}

/**
 * Extracts the bare safe filename from an attachment link (`attachments/foo.png` -> `foo.png`).
 */
export function extractAttachmentFilename(src: string): string | null {
  const normalized = normalizeAttachmentPath(src);
  if (!normalized) return null;
  return normalized.slice(ATTACHMENT_LINK_PREFIX.length);
}

/**
 * Resolves a safe attachment file extension from a MIME type or original
 * filename (images and PDF). Falls back to the filename extension, then `png`.
 */
export function extensionForImageMime(mimeType: string, originalName?: string): string {
  const normalizedMime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (normalizedMime && normalizedMime in MIME_TO_EXTENSION) {
    return MIME_TO_EXTENSION[normalizedMime]!;
  }

  if (originalName) {
    const extMatch = /\.([a-zA-Z0-9]+)$/.exec(originalName.trim());
    if (extMatch) {
      const ext = extMatch[1]!.toLowerCase();
      if (ext in EXTENSION_TO_MIME) {
        return ext === 'jpeg' ? 'jpg' : ext;
      }
    }
  }

  return 'png';
}

/**
 * Resolves an image MIME type from a filename extension.
 */
export function mimeTypeForAttachmentFilename(filename: string): string {
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(filename.trim());
  const ext = extMatch?.[1]?.toLowerCase() ?? '';
  return EXTENSION_TO_MIME[ext] ?? 'application/octet-stream';
}

/**
 * Builds a deterministic, collision-free, filesystem-safe filename for a pasted/uploaded image.
 * Format: `YYYYMMDD-HHMMSS-<slug>-<shortId>.<ext>`
 */
export function buildAttachmentFilename(options: {
  originalName?: string;
  mimeType: string;
  id: string;
  now?: Date;
}): string {
  const now = options.now ?? new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');

  const ext = extensionForImageMime(options.mimeType, options.originalName);

  const rawStem = (options.originalName ?? '')
    .replace(/\.[^./\\]+$/, '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 32);

  const stem = rawStem || (ext === 'pdf' ? 'document' : 'image');
  const shortId =
    options.id
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase()
      .slice(-8) || 'img';

  return `${stamp}-${stem}-${shortId}.${ext}`;
}

/**
 * Returns true when `src` is an inline base64/data URI image (`data:image/...`).
 */
export function isBase64ImageDataUrl(src: string): boolean {
  return /^data:image\/[a-zA-Z0-9.+-]+(?:;[^,]*)?,/i.test(src.trim());
}

/**
 * Decodes a `data:image/...;base64,...` URI into raw binary bytes + MIME type
 * so it can be persisted as a real attachment file instead of inline base64.
 */
export function parseBase64ImageDataUrl(
  src: string,
): { mimeType: string; bytes: Uint8Array } | null {
  const trimmed = src.trim();
  const match = /^data:(image\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    trimmed,
  );
  if (!match) return null;

  const mimeType = match[1]!.toLowerCase();
  const base64Body = match[2]!.replace(/\s+/g, '');
  if (!base64Body) return null;

  try {
    const binary = atob(base64Body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { mimeType, bytes };
  } catch {
    return null;
  }
}

/**
 * Derives a clean default alt label from a filename (strips extension).
 */
export function deriveImageAltText(originalName?: string): string {
  if (!originalName) return 'image';
  const cleaned = originalName
    .trim()
    .replace(/\.[^./\\]+$/, '')
    .replace(/[\r\n[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'image';
}
