import type { Plugin } from 'vite';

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

interface WritableResLike {
  statusCode: number;
  setHeader(name: string, value: string | number): void;
  end(chunk?: string): void;
}

function sendJson(res: WritableResLike, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function createYouTubeMiddleware() {
  return async (
    rawReq: unknown,
    rawRes: unknown,
    next: () => void,
  ): Promise<void> => {
    const req = rawReq as { url?: string; method?: string };
    const res = rawRes as WritableResLike;
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0] ?? '';
    const method = (req.method ?? 'GET').toUpperCase();

    if (pathname !== '/__cortix_youtube/oembed' || method !== 'GET') {
      next();
      return;
    }

    const parsedReqUrl = new URL(rawUrl, 'http://localhost');
    const target = parsedReqUrl.searchParams.get('url') ?? '';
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
  };
}

/**
 * Local oEmbed proxy bridge for YouTube video metadata (title, channel, thumbnail)
 * on Vite dev and preview servers so metadata fetching works without CORS restrictions.
 */
export function cortixYouTubePlugin(): Plugin {
  const middleware = createYouTubeMiddleware();
  return {
    name: 'cortix-youtube-oembed',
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
