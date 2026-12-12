import * as fsPromises from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Plugin } from 'vite';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MiB
const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,179}$/;

const ATTACHMENT_MIME_BY_EXT: Record<string, string> = {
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

function resolveAttachmentsDirectory(): { dir: string; displayDir: string } {
  const home = os.homedir();
  const envDir = process.env?.CORTIX_ATTACHMENTS_DIR?.trim();
  const dir = path.resolve(envDir || path.join(home, '.cortix', 'attachments'));
  const displayDir =
    dir === home || dir.startsWith(`${home}${path.sep}`)
      ? `~${dir.slice(home.length)}`
      : dir;
  return { dir, displayDir };
}

function getAttachmentMime(filename: string): string | null {
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(filename);
  const ext = extMatch?.[1]?.toLowerCase();
  if (!ext) return null;
  return ATTACHMENT_MIME_BY_EXT[ext] ?? null;
}

function resolveSafeFilePath(baseDir: string, filename: string): string | null {
  if (!SAFE_FILENAME_RE.test(filename) || filename.includes('..')) {
    return null;
  }
  const target = path.resolve(baseDir, filename);
  const rel = path.relative(baseDir, target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return target;
}

interface ReadableReqLike {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: 'data', cb: (chunk: Uint8Array) => void): void;
  on(event: 'end', cb: () => void): void;
  on(event: 'error', cb: (err: Error) => void): void;
}

interface WritableResLike {
  statusCode: number;
  setHeader(name: string, value: string | number): void;
  end(chunk?: string | Uint8Array): void;
}

function readRequestBody(req: ReadableReqLike, maxBytes: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.byteLength;
      if (total > maxBytes) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const out = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.byteLength;
      }
      resolve(out);
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function sendJson(res: WritableResLike, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function createAttachmentsMiddleware() {
  const { dir, displayDir } = resolveAttachmentsDirectory();

  return async (
    rawReq: unknown,
    rawRes: unknown,
    next: () => void,
  ): Promise<void> => {
    const req = rawReq as ReadableReqLike;
    const res = rawRes as WritableResLike;
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0] ?? '';
    const method = (req.method ?? 'GET').toUpperCase();

    // 1. Health / capability status probe
    if (pathname === '/__cortix_attachments/status' && method === 'GET') {
      sendJson(res, 200, {
        available: true,
        dir,
        displayDir,
      });
      return;
    }

    // 2. Binary attachment upload (image or PDF) to ~/.cortix/attachments/<filename>
    if (pathname === '/__cortix_attachments/upload' && method === 'POST') {
      const headerFilename = req.headers['x-cortix-filename'];
      const filename = Array.isArray(headerFilename)
        ? headerFilename[0]?.trim() ?? ''
        : headerFilename?.trim() ?? '';

      const targetPath = resolveSafeFilePath(dir, filename);
      const extMime = getAttachmentMime(filename);
      if (!targetPath || !extMime) {
        sendJson(res, 400, { error: 'Invalid attachment filename or unsupported extension' });
        return;
      }

      const rawContentType = req.headers['content-type'];
      const contentType = (
        Array.isArray(rawContentType) ? rawContentType[0] : rawContentType ?? ''
      )
        .split(';')[0]
        ?.trim()
        .toLowerCase();

      if (
        contentType &&
        !contentType.startsWith('image/') &&
        contentType !== 'application/pdf' &&
        contentType !== 'application/octet-stream'
      ) {
        sendJson(res, 415, { error: 'Only image and PDF attachments are supported' });
        return;
      }

      try {
        const bytes = await readRequestBody(req, MAX_UPLOAD_BYTES);
        if (bytes.byteLength === 0) {
          sendJson(res, 400, { error: 'Empty attachment payload' });
          return;
        }

        await fsPromises.mkdir(dir, { recursive: true });
        await fsPromises.writeFile(targetPath, bytes);

        sendJson(res, 201, {
          path: `attachments/${filename}`,
          filename,
          size: bytes.byteLength,
          mimeType:
            contentType &&
            (contentType.startsWith('image/') || contentType === 'application/pdf')
              ? contentType
              : extMime,
          dir,
          displayDir,
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'Attachment exceeds 25 MiB limit' });
          return;
        }
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Failed to save attachment',
        });
      }
      return;
    }

    // 3. Serve saved attachments at /attachments/<filename>
    if (pathname.startsWith('/attachments/') && (method === 'GET' || method === 'HEAD')) {
      const encodedName = pathname.slice('/attachments/'.length);
      let filename: string;
      try {
        filename = decodeURIComponent(encodedName);
      } catch {
        next();
        return;
      }

      const targetPath = resolveSafeFilePath(dir, filename);
      const mime = getAttachmentMime(filename);
      if (!targetPath || !mime) {
        next();
        return;
      }

      try {
        const fileStat = await fsPromises.stat(targetPath);
        if (!fileStat.isFile()) {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Length', fileStat.size);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('X-Content-Type-Options', 'nosniff');

        if (method === 'HEAD') {
          res.end();
          return;
        }

        const bytes = await fsPromises.readFile(targetPath);
        res.end(bytes);
        return;
      } catch {
        next();
        return;
      }
    }

    next();
  };
}

/**
 * Local user-directory attachments bridge for Vite dev and preview servers.
 * Persists pasted/uploaded images and PDFs to `~/.cortix/attachments/` (or
 * `CORTIX_ATTACHMENTS_DIR`) and serves them at `/attachments/<filename>` so
 * Markdown notes only store relative links.
 */
export function cortixAttachmentsPlugin(): Plugin {
  const middleware = createAttachmentsMiddleware();
  return {
    name: 'cortix-local-attachments',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void middleware(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void middleware(req, res, next);
      });
    },
  };
}
