import * as fs from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSyncHubHandler } from './syncHub.js';

const DEFAULT_PORT = 45821;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_JSON_BYTES = 512 * 1024;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,179}$/;

const STATIC_MIME_BY_EXT: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  wasm: 'application/wasm',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
};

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

const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

function extractSafeYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return null;
  const segments = parsed.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    id = segments[0] ?? null;
  } else {
    const first = segments[0]?.toLowerCase() ?? '';
    if (first === 'embed' || first === 'shorts' || first === 'live' || first === 'v') {
      id = segments[1] ?? null;
    } else {
      id = parsed.searchParams.get('v');
    }
  }
  return id && YOUTUBE_VIDEO_ID_RE.test(id) ? id : null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDisplayPath(fullPath: string): string {
  const home = os.homedir();
  if (fullPath === home || fullPath.startsWith(`${home}${path.sep}`)) {
    return `~${fullPath.slice(home.length)}`;
  }
  return fullPath;
}

function resolveAttachmentsDirectory(): { dir: string; displayDir: string } {
  const home = os.homedir();
  const envDir = process.env.CORTIX_ATTACHMENTS_DIR?.trim();
  const dir = path.resolve(envDir || path.join(home, '.cortix', 'attachments'));
  return { dir, displayDir: formatDisplayPath(dir) };
}

function getExtMime(filename: string, table: Record<string, string>): string | null {
  const m = /\.([a-zA-Z0-9]+)$/.exec(filename);
  const ext = m?.[1]?.toLowerCase();
  return ext ? table[ext] ?? null : null;
}

function resolveSafeFilePath(baseDir: string, filename: string): string | null {
  if (!SAFE_FILENAME_RE.test(filename) || filename.includes('..')) return null;
  const target = path.resolve(baseDir, filename);
  const rel = path.relative(baseDir, target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return target;
}

function readBody(req: http.IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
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
      resolve(Buffer.concat(chunks, total));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function writeSse(res: http.ServerResponse, event: string, payload: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

// ---------------------------------------------------------------------------
// Local Pi SDK dynamic loader (syncs with ~/.pi/agent/settings.json)
// ---------------------------------------------------------------------------

interface PiModelLike {
  provider: string;
  id: string;
  name?: string;
}

interface PiAgentSessionLike {
  model?: PiModelLike;
  thinkingLevel?: string;
  subscribe(
    listener: (event: {
      type: string;
      assistantMessageEvent?: { type: string; delta?: string };
    }) => void,
  ): () => void;
  prompt(text: string): Promise<void>;
  abort(): Promise<void>;
  dispose(): void;
  getLastAssistantText(): string | undefined;
  setModel?(model: PiModelLike): Promise<void>;
  setThinkingLevel?(level: string): void;
}

interface PiSdkModule {
  getAgentDir(): string;
  SettingsManager: {
    create(
      cwd?: string,
      agentDir?: string,
    ): {
      getDefaultProvider(): string | undefined;
      getDefaultModel(): string | undefined;
      getDefaultThinkingLevel(): string | undefined;
    };
  };
  ModelRuntime: {
    create(): Promise<{
      getModel(provider: string, id: string): PiModelLike | undefined;
      getAvailable(): Promise<PiModelLike[]>;
    }>;
  };
  SessionManager: {
    inMemory(cwd?: string): unknown;
  };
  createExtensionRuntime(): unknown;
  createAgentSession(options: Record<string, unknown>): Promise<{
    session: PiAgentSessionLike;
  }>;
}

interface PiChatContextPayload {
  kind: 'object' | 'collection';
  objectTitle?: string;
  typeName?: string;
  properties?: Array<{ name: string; value: string }>;
  bodyMarkdown?: string;
  collectionName?: string;
  collectionDescription?: string;
  objectCount?: number;
  propertyNames?: string[];
}

interface ManagedPiSession {
  session: PiAgentSessionLike;
  lastUsedAt: number;
  busy: boolean;
}

let cachedPiSdkPromise: Promise<{ sdk: PiSdkModule; sdkVersion: string | null }> | null =
  null;

function discoverPiSdkCandidates(): string[] {
  const candidates: string[] = [];
  const envPath = process.env.CORTIX_PI_SDK_PATH?.trim();
  if (envPath) candidates.push(path.resolve(envPath));

  const home = os.homedir();
  candidates.push(
    path.join(
      home,
      '.bun',
      'install',
      'global',
      'node_modules',
      '@earendil-works',
      'pi-coding-agent',
      'dist',
      'index.js',
    ),
    path.join(
      home,
      '.npm-global',
      'lib',
      'node_modules',
      '@earendil-works',
      'pi-coding-agent',
      'dist',
      'index.js',
    ),
    '/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent/dist/index.js',
    '/usr/local/lib/node_modules/@earendil-works/pi-coding-agent/dist/index.js',
  );

  const envPathList = process.env.PATH ?? '';
  for (const dir of envPathList.split(':')) {
    if (!dir) continue;
    const binPath = path.join(dir, 'pi');
    try {
      if (fs.existsSync(binPath)) {
        const real = fs.realpathSync(binPath);
        const pkgDir = path.resolve(path.dirname(real), '..', '..');
        const distIndex = path.join(pkgDir, 'dist', 'index.js');
        if (fs.existsSync(distIndex)) candidates.push(distIndex);
      }
    } catch {
      // Ignore
    }
  }

  return Array.from(new Set(candidates));
}

function readSdkVersionNear(indexPath: string): string | null {
  try {
    const pkgPath = path.resolve(path.dirname(indexPath), '..', 'package.json');
    if (!fs.existsSync(pkgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
    return typeof parsed.version === 'string' ? parsed.version : null;
  } catch {
    return null;
  }
}

async function loadPiSdk(): Promise<{ sdk: PiSdkModule; sdkVersion: string | null }> {
  if (cachedPiSdkPromise) return cachedPiSdkPromise;

  cachedPiSdkPromise = (async () => {
    for (const candidate of discoverPiSdkCandidates()) {
      if (!fs.existsSync(candidate)) continue;
      const mod = (await import(pathToFileURL(candidate).href)) as unknown as PiSdkModule;
      if (typeof mod.createAgentSession === 'function') {
        return { sdk: mod, sdkVersion: readSdkVersionNear(candidate) };
      }
    }
    throw new Error(
      'Pi SDK (@earendil-works/pi-coding-agent) not found on this machine.',
    );
  })().catch((err) => {
    cachedPiSdkPromise = null;
    throw err;
  });

  return cachedPiSdkPromise;
}

async function resolveDefaultPiConfig(sdk: PiSdkModule) {
  const cwd = os.homedir();
  const agentDir = sdk.getAgentDir();
  const settingsManager = sdk.SettingsManager.create(cwd, agentDir);
  const modelRuntime = await sdk.ModelRuntime.create();

  const defaultProvider = settingsManager.getDefaultProvider();
  const defaultModelId = settingsManager.getDefaultModel();
  const thinkingLevel = settingsManager.getDefaultThinkingLevel() ?? 'off';

  let model: PiModelLike | undefined;
  if (defaultProvider && defaultModelId) {
    model = modelRuntime.getModel(defaultProvider, defaultModelId);
  }
  if (!model) {
    const available = await modelRuntime.getAvailable();
    model = available[0];
  }

  return { cwd, agentDir, settingsManager, modelRuntime, model, thinkingLevel };
}

function buildCortixSystemPrompt(locale?: 'en' | 'zh'): string {
  const langRule =
    locale === 'zh'
      ? 'Respond in Simplified Chinese unless the user writes in another language.'
      : 'Match the user’s language (English or Chinese).';
  return [
    'You are Cortix AI, a local-first personal knowledge management (PKM) assistant running through the user’s local Pi SDK.',
    'Cortix follows an "Everything is an Object" model with typed objects, structured properties, Daily Notes, and Markdown notes.',
    langRule,
    'Be concise, clear, and well-structured using clean GitHub-Flavored Markdown.',
  ].join('\n');
}

function buildPromptWithContext(
  userMessage: string,
  context?: PiChatContextPayload | null,
): string {
  if (!context) return userMessage;
  if (context.kind === 'object') {
    const lines: string[] = ['<cortix_current_object>'];
    if (context.typeName) lines.push(`Type: ${context.typeName}`);
    if (context.objectTitle) lines.push(`Title: ${context.objectTitle}`);
    if (context.properties && context.properties.length > 0) {
      lines.push('Properties:');
      for (const prop of context.properties.slice(0, 20)) {
        lines.push(`- ${prop.name}: ${prop.value}`);
      }
    }
    if (context.bodyMarkdown?.trim()) {
      lines.push('', 'Note Markdown:', context.bodyMarkdown.trim().slice(0, 12000));
    }
    lines.push('</cortix_current_object>', '', userMessage);
    return lines.join('\n');
  }
  if (context.kind === 'collection') {
    const lines: string[] = ['<cortix_current_collection>'];
    if (context.collectionName) lines.push(`Collection: ${context.collectionName}`);
    if (context.collectionDescription) {
      lines.push(`Description: ${context.collectionDescription}`);
    }
    if (typeof context.objectCount === 'number') {
      lines.push(`Object count: ${context.objectCount}`);
    }
    if (context.propertyNames && context.propertyNames.length > 0) {
      lines.push(`Schema properties: ${context.propertyNames.join(', ')}`);
    }
    lines.push('</cortix_current_collection>', '', userMessage);
    return lines.join('\n');
  }
  return userMessage;
}

// ---------------------------------------------------------------------------
// Embedded Loopback Server
// ---------------------------------------------------------------------------

export interface CortixDesktopServer {
  url: string;
  port: number;
  close(): Promise<void>;
}

export async function startCortixDesktopServer(
  webDistDir: string,
): Promise<CortixDesktopServer> {
  const { dir: attachmentsDir, displayDir: attachmentsDisplayDir } =
    resolveAttachmentsDirectory();
  const piSessions = new Map<string, ManagedPiSession>();
  const syncHandler = createSyncHubHandler();

  const getOrCreatePiSession = async (
    sessionId: string,
    locale?: 'en' | 'zh',
  ): Promise<ManagedPiSession> => {
    const { sdk } = await loadPiSdk();
    const config = await resolveDefaultPiConfig(sdk);

    const existing = piSessions.get(sessionId);
    if (existing) {
      existing.lastUsedAt = Date.now();
      if (
        config.model &&
        existing.session.setModel &&
        (existing.session.model?.provider !== config.model.provider ||
          existing.session.model?.id !== config.model.id)
      ) {
        await existing.session.setModel(config.model);
      }
      if (
        config.thinkingLevel &&
        existing.session.setThinkingLevel &&
        existing.session.thinkingLevel !== config.thinkingLevel
      ) {
        existing.session.setThinkingLevel(config.thinkingLevel);
      }
      return existing;
    }

    const systemPrompt = buildCortixSystemPrompt(locale);
    const resourceLoader = {
      getExtensions: () => ({
        extensions: [],
        errors: [],
        runtime: sdk.createExtensionRuntime(),
      }),
      getSkills: () => ({ skills: [], diagnostics: [] }),
      getPrompts: () => ({ prompts: [], diagnostics: [] }),
      getThemes: () => ({ themes: [], diagnostics: [] }),
      getAgentsFiles: () => ({ agentsFiles: [] }),
      getSystemPrompt: () => systemPrompt,
      getSystemPromptSource: () => undefined,
      getAppendSystemPrompt: () => [],
      getAppendSystemPromptSources: () => [],
      extendResources: () => {},
      reload: async () => {},
    };

    const { session } = await sdk.createAgentSession({
      cwd: config.cwd,
      agentDir: config.agentDir,
      model: config.model,
      thinkingLevel: config.thinkingLevel,
      modelRuntime: config.modelRuntime,
      resourceLoader,
      noTools: true,
      sessionManager: sdk.SessionManager.inMemory(config.cwd),
      settingsManager: config.settingsManager,
    });

    const managed: ManagedPiSession = {
      session,
      lastUsedAt: Date.now(),
      busy: false,
    };
    piSessions.set(sessionId, managed);
    return managed;
  };

  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?')[0] ?? '/';
    const method = (req.method ?? 'GET').toUpperCase();

    try {
      // --- 0. Local-Hub Sync Routes ---
      if (pathname.startsWith('/__cortix_sync/')) {
        await syncHandler.middleware(req, res, () => {});
        return;
      }

      // --- 1. Attachments Bridge (images & PDFs) ---
      if (pathname === '/__cortix_attachments/status' && method === 'GET') {
        sendJson(res, 200, {
          available: true,
          dir: attachmentsDir,
          displayDir: attachmentsDisplayDir,
        });
        return;
      }

      if (pathname === '/__cortix_attachments/upload' && method === 'POST') {
        const headerFilename = req.headers['x-cortix-filename'];
        const filename = (
          Array.isArray(headerFilename) ? headerFilename[0] : headerFilename ?? ''
        ).trim();

        const targetPath = resolveSafeFilePath(attachmentsDir, filename);
        const extMime = getExtMime(filename, ATTACHMENT_MIME_BY_EXT);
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

        const bytes = await readBody(req, MAX_UPLOAD_BYTES);
        if (bytes.byteLength === 0) {
          sendJson(res, 400, { error: 'Empty attachment payload' });
          return;
        }

        await fsPromises.mkdir(attachmentsDir, { recursive: true });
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
          dir: attachmentsDir,
          displayDir: attachmentsDisplayDir,
        });
        return;
      }

      if (pathname.startsWith('/attachments/') && (method === 'GET' || method === 'HEAD')) {
        let filename: string;
        try {
          filename = decodeURIComponent(pathname.slice('/attachments/'.length));
        } catch {
          res.statusCode = 400;
          res.end('Bad Request');
          return;
        }
        const targetPath = resolveSafeFilePath(attachmentsDir, filename);
        const mime = getExtMime(filename, ATTACHMENT_MIME_BY_EXT);
        if (!targetPath || !mime) {
          res.statusCode = 404;
          res.end('Not Found');
          return;
        }
        try {
          const st = await fsPromises.stat(targetPath);
          if (!st.isFile()) {
            res.statusCode = 404;
            res.end('Not Found');
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', mime);
          res.setHeader('Content-Length', st.size);
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          if (method === 'HEAD') {
            res.end();
            return;
          }
          res.end(await fsPromises.readFile(targetPath));
          return;
        } catch {
          res.statusCode = 404;
          res.end('Not Found');
          return;
        }
      }

      // --- 2. Pi SDK AI Assistant Bridge ---
      if (pathname === '/__cortix_ai/status' && method === 'GET') {
        try {
          const { sdk, sdkVersion } = await loadPiSdk();
          const config = await resolveDefaultPiConfig(sdk);
          sendJson(res, 200, {
            available: true,
            sdkVersion,
            agentDir: formatDisplayPath(config.agentDir),
            defaultModel: config.model
              ? {
                  provider: config.model.provider,
                  id: config.model.id,
                  name: config.model.name ?? config.model.id,
                }
              : null,
            thinkingLevel: config.thinkingLevel,
          });
        } catch (err) {
          sendJson(res, 200, {
            available: false,
            sdkVersion: null,
            agentDir: null,
            defaultModel: null,
            thinkingLevel: null,
            error: err instanceof Error ? err.message : 'Pi SDK unavailable',
          });
        }
        return;
      }

      if (pathname === '/__cortix_ai/abort' && method === 'POST') {
        const raw = await readBody(req, MAX_JSON_BYTES);
        const parsed = JSON.parse(raw.toString('utf-8') || '{}') as { sessionId?: string };
        const sid = parsed.sessionId?.trim();
        if (sid && piSessions.has(sid)) {
          await piSessions.get(sid)!.session.abort();
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/__cortix_ai/reset' && method === 'POST') {
        const raw = await readBody(req, MAX_JSON_BYTES);
        const parsed = JSON.parse(raw.toString('utf-8') || '{}') as { sessionId?: string };
        const sid = parsed.sessionId?.trim();
        if (sid && piSessions.has(sid)) {
          const entry = piSessions.get(sid)!;
          piSessions.delete(sid);
          try {
            await entry.session.abort();
          } catch {
            // Ignore
          }
          entry.session.dispose();
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/__cortix_ai/chat' && method === 'POST') {
        const raw = await readBody(req, MAX_JSON_BYTES);
        const body = JSON.parse(raw.toString('utf-8') || '{}') as {
          sessionId?: string;
          message?: string;
          locale?: 'en' | 'zh';
          context?: PiChatContextPayload | null;
        };

        const sessionId = body.sessionId?.trim() || 'default';
        const userMessage = body.message?.trim() ?? '';
        if (!userMessage) {
          sendJson(res, 400, { error: 'Message cannot be empty' });
          return;
        }

        const managed = await getOrCreatePiSession(sessionId, body.locale);
        if (managed.busy) {
          sendJson(res, 409, { error: 'Assistant is already responding' });
          return;
        }

        managed.busy = true;
        managed.lastUsedAt = Date.now();

        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders();

        const activeModel = managed.session.model;
        writeSse(res, 'meta', {
          sessionId,
          model: activeModel
            ? {
                provider: activeModel.provider,
                id: activeModel.id,
                name: activeModel.name ?? activeModel.id,
              }
            : null,
          thinkingLevel: managed.session.thinkingLevel ?? 'off',
        });

        let disconnected = false;
        req.on('close', () => {
          if (!res.writableEnded) {
            disconnected = true;
            void managed.session.abort();
          }
        });

        let streamed = '';
        const unsub = managed.session.subscribe((ev) => {
          if (disconnected || res.writableEnded) return;
          if (ev.type !== 'message_update' || !ev.assistantMessageEvent) return;
          const sub = ev.assistantMessageEvent;
          if (sub.type === 'text_delta' && typeof sub.delta === 'string') {
            streamed += sub.delta;
            writeSse(res, 'delta', { delta: sub.delta });
          } else if (sub.type === 'thinking_start') {
            writeSse(res, 'thinking', { state: 'start' });
          } else if (sub.type === 'thinking_end') {
            writeSse(res, 'thinking', { state: 'end' });
          }
        });

        try {
          await managed.session.prompt(
            buildPromptWithContext(userMessage, body.context),
          );
          if (!disconnected && !res.writableEnded) {
            writeSse(res, 'done', {
              text: managed.session.getLastAssistantText() ?? streamed,
            });
            res.end();
          }
        } catch (err) {
          if (!disconnected && !res.writableEnded) {
            writeSse(res, 'error', {
              message: err instanceof Error ? err.message : 'Assistant request failed',
            });
            res.end();
          }
        } finally {
          unsub();
          managed.busy = false;
          managed.lastUsedAt = Date.now();
        }
        return;
      }

      // --- 2b. YouTube oEmbed Metadata Bridge ---
      if (pathname === '/__cortix_youtube/oembed' && method === 'GET') {
        const parsedReq = new URL(rawUrl, 'http://127.0.0.1');
        const target = parsedReq.searchParams.get('url') ?? '';
        const videoId = extractSafeYouTubeVideoId(target);
        if (!videoId) {
          sendJson(res, 400, { error: 'Invalid YouTube video URL' });
          return;
        }
        const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
        try {
          const upstream = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
            { signal: AbortSignal.timeout(4000) },
          );
          if (!upstream.ok) {
            sendJson(res, 502, { error: `YouTube oEmbed returned ${upstream.status}` });
            return;
          }
          const data = (await upstream.json()) as {
            title?: string;
            author_name?: string;
            author_url?: string;
            thumbnail_url?: string;
          };
          sendJson(res, 200, {
            videoId,
            title: typeof data.title === 'string' ? data.title : undefined,
            authorName: typeof data.author_name === 'string' ? data.author_name : undefined,
            authorUrl: typeof data.author_url === 'string' ? data.author_url : undefined,
            thumbnailUrl: typeof data.thumbnail_url === 'string' ? data.thumbnail_url : undefined,
          });
        } catch (err) {
          sendJson(res, 502, {
            error: err instanceof Error ? err.message : 'Failed to fetch YouTube metadata',
          });
        }
        return;
      }

      // --- 3. Static Built Cortix Web SPA (`web-dist`) ---
      if (method !== 'GET' && method !== 'HEAD') {
        res.statusCode = 405;
        res.end('Method Not Allowed');
        return;
      }

      let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      try {
        relPath = decodeURIComponent(relPath);
      } catch {
        res.statusCode = 400;
        res.end('Bad Request');
        return;
      }

      const resolvedStatic = path.resolve(webDistDir, relPath);
      const relCheck = path.relative(webDistDir, resolvedStatic);
      const isInsideWebDist =
        !relCheck.startsWith('..') && !path.isAbsolute(relCheck);

      let fileToServe: string | null = null;
      if (isInsideWebDist) {
        try {
          const st = await fsPromises.stat(resolvedStatic);
          if (st.isFile()) {
            fileToServe = resolvedStatic;
          }
        } catch {
          // Fall through to SPA index.html
        }
      }

      // SPA route fallback (/type/*, /daily/*, /object/*)
      if (!fileToServe && !path.extname(relPath)) {
        fileToServe = path.join(webDistDir, 'index.html');
      }

      if (!fileToServe) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }

      const fileStat = await fsPromises.stat(fileToServe);
      const mime =
        getExtMime(fileToServe, STATIC_MIME_BY_EXT) ?? 'application/octet-stream';
      const isHashedAsset = fileToServe.includes(`${path.sep}assets${path.sep}`);

      res.statusCode = 200;
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Length', fileStat.size);
      res.setHeader(
        'Cache-Control',
        isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
      if (method === 'HEAD') {
        res.end();
        return;
      }
      res.end(await fsPromises.readFile(fileToServe));
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'Payload too large' });
        return;
      }
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Internal Server Error',
      });
    }
  });

  const desiredPort = Number(process.env.CORTIX_DESKTOP_PORT) || DEFAULT_PORT;

  const listenOn = (port: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? addr.port : port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    });

  let actualPort: number;
  try {
    actualPort = await listenOn(desiredPort);
  } catch {
    actualPort = await listenOn(0);
  }

  return {
    url: `http://127.0.0.1:${actualPort}`,
    port: actualPort,
    async close() {
      for (const entry of piSessions.values()) {
        try {
          entry.session.dispose();
        } catch {
          // Ignore
        }
      }
      piSessions.clear();
      syncHandler.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
