import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';

interface PiModelLike {
  provider: string;
  id: string;
  name?: string;
}

interface PiAssistantMessageEventLike {
  type: string;
  delta?: string;
}

interface PiSessionEventLike {
  type: string;
  assistantMessageEvent?: PiAssistantMessageEventLike;
}

interface PiAgentSessionLike {
  model?: PiModelLike;
  thinkingLevel?: string;
  isStreaming?: boolean;
  subscribe(listener: (event: PiSessionEventLike) => void): () => void;
  prompt(text: string): Promise<void>;
  abort(): Promise<void>;
  dispose(): void;
  getLastAssistantText(): string | undefined;
  setModel?(model: PiModelLike): Promise<void>;
  setThinkingLevel?(level: string): void;
}

interface PiModelRuntimeLike {
  getModel(provider: string, id: string): PiModelLike | undefined;
  getAvailable(): Promise<PiModelLike[]>;
}

interface PiSettingsManagerLike {
  getDefaultProvider(): string | undefined;
  getDefaultModel(): string | undefined;
  getDefaultThinkingLevel(): string | undefined;
}

interface PiSdkModule {
  getAgentDir(): string;
  SettingsManager: {
    create(cwd?: string, agentDir?: string): PiSettingsManagerLike;
  };
  ModelRuntime: {
    create(options?: { authPath?: string; modelsPath?: string }): Promise<PiModelRuntimeLike>;
  };
  SessionManager: {
    inMemory(cwd?: string): unknown;
  };
  createExtensionRuntime(): unknown;
  createAgentSession(options: {
    cwd?: string;
    agentDir?: string;
    model?: PiModelLike;
    thinkingLevel?: string;
    modelRuntime?: PiModelRuntimeLike;
    resourceLoader?: unknown;
    noTools?: boolean;
    sessionManager?: unknown;
    settingsManager?: PiSettingsManagerLike;
  }): Promise<{
    session: PiAgentSessionLike;
    modelFallbackMessage?: string;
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

interface PiChatRequestBody {
  sessionId?: string;
  message?: string;
  locale?: 'en' | 'zh';
  context?: PiChatContextPayload | null;
}

interface ReadableReqLike {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: 'data', cb: (chunk: Uint8Array) => void): void;
  on(event: 'end', cb: () => void): void;
  on(event: 'error', cb: (err: Error) => void): void;
  on(event: 'close', cb: () => void): void;
}

interface WritableResLike {
  statusCode: number;
  writableEnded?: boolean;
  setHeader(name: string, value: string | number): void;
  write(chunk: string): boolean;
  end(chunk?: string): void;
  flushHeaders?(): void;
}

interface ManagedSession {
  session: PiAgentSessionLike;
  lastUsedAt: number;
  busy: boolean;
}

const MAX_BODY_BYTES = 512 * 1024; // 512 KiB JSON request limit
const MAX_SESSIONS = 12;
const SESSION_IDLE_TTL_MS = 30 * 60 * 1000;

let cachedSdkPromise: Promise<{ sdk: PiSdkModule; sdkVersion: string | null }> | null =
  null;

function discoverPiSdkCandidates(): string[] {
  const candidates: string[] = [];
  const envPath = process.env?.CORTIX_PI_SDK_PATH?.trim();
  if (envPath) {
    candidates.push(path.resolve(envPath));
  }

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

  // Also check `pi` executable symlink on PATH
  const envPathList = process.env?.PATH ?? '';
  for (const dir of envPathList.split(':')) {
    if (!dir) continue;
    const binPath = path.join(dir, 'pi');
    try {
      if (fs.existsSync(binPath)) {
        const real = fs.realpathSync(binPath);
        const pkgDir = path.resolve(path.dirname(real), '..', '..');
        const distIndex = path.join(pkgDir, 'dist', 'index.js');
        if (fs.existsSync(distIndex)) {
          candidates.push(distIndex);
        }
      }
    } catch {
      // Ignore unreadable PATH entries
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
  if (cachedSdkPromise) return cachedSdkPromise;

  cachedSdkPromise = (async () => {
    // 1. Try workspace/local package resolution first
    try {
      const bareSpec = '@earendil-works/pi-coding-agent';
      const mod = (await import(/* @vite-ignore */ bareSpec)) as unknown as PiSdkModule;
      if (typeof mod.createAgentSession === 'function') {
        return { sdk: mod, sdkVersion: null };
      }
    } catch {
      // Fall through to global Pi installation discovery
    }

    // 2. Discover local installed Pi SDK
    for (const candidate of discoverPiSdkCandidates()) {
      if (!fs.existsSync(candidate)) continue;
      const mod = (await import(
        /* @vite-ignore */ pathToFileURL(candidate).href
      )) as unknown as PiSdkModule;
      if (typeof mod.createAgentSession === 'function') {
        return { sdk: mod, sdkVersion: readSdkVersionNear(candidate) };
      }
    }

    throw new Error(
      'Pi SDK (@earendil-works/pi-coding-agent) was not found on this machine. Install Pi or set CORTIX_PI_SDK_PATH.',
    );
  })().catch((err) => {
    cachedSdkPromise = null;
    throw err;
  });

  return cachedSdkPromise;
}

function formatDisplayPath(fullPath: string): string {
  const home = os.homedir();
  if (fullPath === home || fullPath.startsWith(`${home}${path.sep}`)) {
    return `~${fullPath.slice(home.length)}`;
  }
  return fullPath;
}

async function resolveDefaultPiConfig(sdk: PiSdkModule) {
  const cwd = process.cwd();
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

  return {
    cwd,
    agentDir,
    settingsManager,
    modelRuntime,
    model,
    thinkingLevel,
  };
}

function buildCortixSystemPrompt(locale?: 'en' | 'zh'): string {
  const langRule =
    locale === 'zh'
      ? 'Respond in Simplified Chinese unless the user writes in another language.'
      : 'Match the user’s language (English or Chinese).';

  return [
    'You are Cortix AI, a local-first personal knowledge management (PKM) assistant running through the user’s local Pi SDK.',
    'Cortix follows an "Everything is an Object" model: users organize typed objects (Books, People, Pages, Projects, Tags, etc.) with structured properties and Markdown notes.',
    langRule,
    'Guidelines:',
    '- Be concise, clear, and well-structured using clean GitHub-Flavored Markdown.',
    '- When object or collection context is provided, ground your answer directly in it.',
    '- When asked to rewrite, summarize, outline, or generate note content, produce clean Markdown ready to append directly into a Cortix note.',
    '- Never fabricate facts about objects that were not provided in the context.',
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
    if (context.bodyMarkdown && context.bodyMarkdown.trim()) {
      const trimmedBody = context.bodyMarkdown.trim().slice(0, 12000);
      lines.push('', 'Note Markdown:', trimmedBody);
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

function readJsonBody<T>(req: ReadableReqLike): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.byteLength;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        reject(new Error('Request payload too large'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      try {
        const text = new TextDecoder().decode(merged);
        resolve((text ? JSON.parse(text) : {}) as T);
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function sendJson(res: WritableResLike, statusCode: number, data: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function writeSse(res: WritableResLike, event: string, payload: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function createPiAiMiddleware() {
  const sessions = new Map<string, ManagedSession>();

  const pruneIdleSessions = () => {
    const now = Date.now();
    for (const [id, entry] of sessions.entries()) {
      if (!entry.busy && now - entry.lastUsedAt > SESSION_IDLE_TTL_MS) {
        entry.session.dispose();
        sessions.delete(id);
      }
    }
    while (sessions.size >= MAX_SESSIONS) {
      let oldestId: string | null = null;
      let oldestTime = Infinity;
      for (const [id, entry] of sessions.entries()) {
        if (!entry.busy && entry.lastUsedAt < oldestTime) {
          oldestTime = entry.lastUsedAt;
          oldestId = id;
        }
      }
      if (!oldestId) break;
      sessions.get(oldestId)?.session.dispose();
      sessions.delete(oldestId);
    }
  };

  const getOrCreateSession = async (
    sessionId: string,
    locale?: 'en' | 'zh',
  ): Promise<ManagedSession> => {
    const { sdk } = await loadPiSdk();
    const config = await resolveDefaultPiConfig(sdk);

    const existing = sessions.get(sessionId);
    if (existing) {
      existing.lastUsedAt = Date.now();
      // Keep synced with the user's current Pi default model & thinking level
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

    pruneIdleSessions();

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

    const managed: ManagedSession = {
      session,
      lastUsedAt: Date.now(),
      busy: false,
    };
    sessions.set(sessionId, managed);
    return managed;
  };

  const disposeAll = () => {
    for (const entry of sessions.values()) {
      try {
        entry.session.dispose();
      } catch {
        // Ignore dispose errors on shutdown
      }
    }
    sessions.clear();
  };

  const handler = async (
    rawReq: unknown,
    rawRes: unknown,
    next: () => void,
  ): Promise<void> => {
    const req = rawReq as ReadableReqLike;
    const res = rawRes as WritableResLike;
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0] ?? '';
    const method = (req.method ?? 'GET').toUpperCase();

    // 1. Probe Pi SDK availability & synced default model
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

    // 2. Abort active generation for a session
    if (pathname === '/__cortix_ai/abort' && method === 'POST') {
      try {
        const body = await readJsonBody<{ sessionId?: string }>(req);
        const sid = body.sessionId?.trim();
        if (sid && sessions.has(sid)) {
          await sessions.get(sid)!.session.abort();
        }
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : 'Abort failed',
        });
      }
      return;
    }

    // 3. Reset / dispose conversation session
    if (pathname === '/__cortix_ai/reset' && method === 'POST') {
      try {
        const body = await readJsonBody<{ sessionId?: string }>(req);
        const sid = body.sessionId?.trim();
        if (sid && sessions.has(sid)) {
          const entry = sessions.get(sid)!;
          sessions.delete(sid);
          try {
            await entry.session.abort();
          } catch {
            // Ignore
          }
          entry.session.dispose();
        }
        sendJson(res, 200, { ok: true });
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : 'Reset failed',
        });
      }
      return;
    }

    // 4. Streaming chat over SSE using local Pi SDK + synced default model
    if (pathname === '/__cortix_ai/chat' && method === 'POST') {
      let body: PiChatRequestBody;
      try {
        body = await readJsonBody<PiChatRequestBody>(req);
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : 'Invalid request body',
        });
        return;
      }

      const sessionId = body.sessionId?.trim() || 'default';
      const userMessage = body.message?.trim() ?? '';
      if (!userMessage) {
        sendJson(res, 400, { error: 'Message cannot be empty' });
        return;
      }

      let managed: ManagedSession;
      try {
        managed = await getOrCreateSession(sessionId, body.locale);
      } catch (err) {
        sendJson(res, 503, {
          error: err instanceof Error ? err.message : 'Failed to initialize Pi SDK session',
        });
        return;
      }

      if (managed.busy) {
        sendJson(res, 409, {
          error: 'Assistant is already responding in this session',
        });
        return;
      }

      managed.busy = true;
      managed.lastUsedAt = Date.now();

      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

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

      let clientDisconnected = false;
      const onClose = () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
          void managed.session.abort();
        }
      };
      req.on('close', onClose);

      let streamedText = '';
      const unsubscribe = managed.session.subscribe((event) => {
        if (clientDisconnected || res.writableEnded) return;
        if (event.type !== 'message_update' || !event.assistantMessageEvent) return;

        const sub = event.assistantMessageEvent;
        if (sub.type === 'text_delta' && typeof sub.delta === 'string') {
          streamedText += sub.delta;
          writeSse(res, 'delta', { delta: sub.delta });
        } else if (sub.type === 'thinking_start') {
          writeSse(res, 'thinking', { state: 'start' });
        } else if (sub.type === 'thinking_end') {
          writeSse(res, 'thinking', { state: 'end' });
        }
      });

      try {
        const promptText = buildPromptWithContext(userMessage, body.context);
        await managed.session.prompt(promptText);
        if (!clientDisconnected && !res.writableEnded) {
          const finalText = managed.session.getLastAssistantText() ?? streamedText;
          writeSse(res, 'done', { text: finalText });
          res.end();
        }
      } catch (err) {
        if (!clientDisconnected && !res.writableEnded) {
          writeSse(res, 'error', {
            message: err instanceof Error ? err.message : 'Assistant request failed',
          });
          res.end();
        }
      } finally {
        unsubscribe();
        managed.busy = false;
        managed.lastUsedAt = Date.now();
      }
      return;
    }

    next();
  };

  return { handler, disposeAll };
}

/**
 * Local Pi SDK AI Assistant bridge for Vite dev and preview servers.
 * Automatically discovers `@earendil-works/pi-coding-agent` and syncs with
 * the user's configured default model in `~/.pi/agent/settings.json`.
 */
export function cortixPiAiPlugin(): Plugin {
  const { handler, disposeAll } = createPiAiMiddleware();
  return {
    name: 'cortix-pi-ai-assistant',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next);
      });
      server.httpServer?.on('close', disposeAll);
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next);
      });
      server.httpServer?.on('close', disposeAll);
    },
  };
}
