export interface PiAiModelInfo {
  provider: string;
  id: string;
  name: string;
}

export interface PiAiStatus {
  available: boolean;
  sdkVersion: string | null;
  agentDir: string | null;
  defaultModel: PiAiModelInfo | null;
  thinkingLevel: string | null;
  error?: string;
}

export interface PiChatContext {
  kind: 'object' | 'collection';
  objectId?: string;
  objectTitle?: string;
  typeName?: string;
  properties?: Array<{ name: string; value: string }>;
  bodyMarkdown?: string;
  collectionName?: string;
  collectionDescription?: string;
  objectCount?: number;
  propertyNames?: string[];
}

export interface StreamPiChatParams {
  sessionId: string;
  message: string;
  locale: 'en' | 'zh';
  context?: PiChatContext | null;
}

export interface StreamPiChatCallbacks {
  onMeta?: (meta: {
    sessionId: string;
    model: PiAiModelInfo | null;
    thinkingLevel: string;
  }) => void;
  onThinking?: (state: 'start' | 'end') => void;
  onDelta?: (delta: string) => void;
  onDone?: (finalText: string) => void;
  onError?: (message: string) => void;
}

export async function fetchPiAiStatus(): Promise<PiAiStatus> {
  try {
    const res = await fetch('/__cortix_ai/status', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        available: false,
        sdkVersion: null,
        agentDir: null,
        defaultModel: null,
        thinkingLevel: null,
        error: `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as Partial<PiAiStatus>;
    return {
      available: data.available === true,
      sdkVersion: typeof data.sdkVersion === 'string' ? data.sdkVersion : null,
      agentDir: typeof data.agentDir === 'string' ? data.agentDir : null,
      defaultModel: data.defaultModel ?? null,
      thinkingLevel: typeof data.thinkingLevel === 'string' ? data.thinkingLevel : null,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch {
    return {
      available: false,
      sdkVersion: null,
      agentDir: null,
      defaultModel: null,
      thinkingLevel: null,
      error: 'Local Pi SDK bridge unreachable',
    };
  }
}

export async function abortPiAiChat(sessionId: string): Promise<void> {
  try {
    await fetch('/__cortix_ai/abort', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
  } catch {
    // Ignore network errors during abort
  }
}

export async function resetPiAiSession(sessionId: string): Promise<void> {
  try {
    await fetch('/__cortix_ai/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
  } catch {
    // Ignore network errors during reset
  }
}

export async function streamPiAiChat(
  params: StreamPiChatParams,
  callbacks: StreamPiChatCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch('/__cortix_ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // Ignore JSON parse errors
    }
    throw new Error(message);
  }

  if (!res.body) {
    throw new Error('Streaming response body unavailable');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.replace(/\r$/, '');
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      return;
    }

    switch (eventName) {
      case 'meta':
        callbacks.onMeta?.({
          sessionId: String(parsed.sessionId ?? params.sessionId),
          model: (parsed.model as PiAiModelInfo | null) ?? null,
          thinkingLevel: String(parsed.thinkingLevel ?? 'off'),
        });
        break;
      case 'thinking':
        if (parsed.state === 'start' || parsed.state === 'end') {
          callbacks.onThinking?.(parsed.state);
        }
        break;
      case 'delta':
        if (typeof parsed.delta === 'string') {
          callbacks.onDelta?.(parsed.delta);
        }
        break;
      case 'done':
        callbacks.onDone?.(typeof parsed.text === 'string' ? parsed.text : '');
        break;
      case 'error':
        callbacks.onError?.(
          typeof parsed.message === 'string' ? parsed.message : 'Assistant error',
        );
        break;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIndex = buffer.indexOf('\n\n');
      while (sepIndex !== -1) {
        const block = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);
        processBlock(block);
        sepIndex = buffer.indexOf('\n\n');
      }
    }

    if (buffer.trim()) {
      processBlock(buffer);
    }
  } finally {
    reader.releaseLock();
  }
}
