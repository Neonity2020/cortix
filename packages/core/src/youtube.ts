import type { ObjectTypeSchema, SpaceObject } from './types/schema';
import { normalizeUrl } from './utils';

export const YOUTUBE_TYPE_ID = 'type_youtube';
export const YOUTUBE_URL_PROP_ID = 'prop_youtube_url';
export const YOUTUBE_CHANNEL_PROP_ID = 'prop_youtube_channel';
export const YOUTUBE_STATUS_PROP_ID = 'prop_youtube_status';
export const YOUTUBE_DURATION_PROP_ID = 'prop_youtube_duration';
export const YOUTUBE_PUBLISHED_PROP_ID = 'prop_youtube_published';
export const YOUTUBE_TAGS_PROP_ID = 'prop_youtube_tags';
export const YOUTUBE_FAVORITE_PROP_ID = 'prop_youtube_favorite';

export const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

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

export interface ParsedYouTubeUrl {
  videoId: string;
  startSeconds?: number;
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  highResThumbnailUrl: string;
}

/**
 * Parses YouTube timestamp strings such as `"90"`, `"90s"`, `"2m30s"`, or `"1h2m3s"`.
 * Returns a positive integer number of seconds, or `undefined` when absent/invalid.
 */
export function parseYouTubeTimestamp(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return undefined;

  if (/^\d+s?$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed.replace(/s$/, ''), 10);
    return Number.isFinite(secs) && secs > 0 ? secs : undefined;
  }

  const hmsMatch = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(trimmed);
  if (!hmsMatch) return undefined;
  const [, hStr, mStr, sStr] = hmsMatch;
  if (!hStr && !mStr && !sStr) return undefined;

  const hours = hStr ? Number.parseInt(hStr, 10) : 0;
  const minutes = mStr ? Number.parseInt(mStr, 10) : 0;
  const seconds = sStr ? Number.parseInt(sStr, 10) : 0;
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? total : undefined;
}

function parseNormalizedYouTubeUrl(rawUrl: string | null | undefined): URL | null {
  if (!rawUrl) return null;
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) return null;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractVideoIdFromParsedUrl(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split('/').filter(Boolean);

  let candidate: string | null = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = segments[0] ?? null;
  } else {
    const first = segments[0]?.toLowerCase() ?? '';
    if (first === 'watch' || segments.length === 0) {
      candidate = parsed.searchParams.get('v');
    } else if (
      first === 'embed' ||
      first === 'shorts' ||
      first === 'live' ||
      first === 'v'
    ) {
      candidate = segments[1] ?? null;
    } else {
      candidate = parsed.searchParams.get('v');
    }
  }

  if (!candidate) return null;
  const trimmed = candidate.trim();
  return YOUTUBE_VIDEO_ID_RE.test(trimmed) ? trimmed : null;
}

/**
 * Extracts and validates an 11-character YouTube video ID from any supported
 * YouTube URL (`watch?v=`, `youtu.be/`, `shorts/`, `embed/`, `live/`, `v/`).
 */
export function extractYouTubeVideoId(rawUrl: string | null | undefined): string | null {
  const parsed = parseNormalizedYouTubeUrl(rawUrl);
  if (!parsed) return null;
  return extractVideoIdFromParsedUrl(parsed);
}

/**
 * Builds a privacy-enhanced YouTube embed URL (`youtube-nocookie.com`).
 */
export function buildYouTubeEmbedUrl(
  videoId: string,
  options?: { startSeconds?: number; autoplay?: boolean },
): string {
  const params = new URLSearchParams({ rel: '0' });
  if (options?.startSeconds && options.startSeconds > 0) {
    params.set('start', String(Math.floor(options.startSeconds)));
  }
  if (options?.autoplay) {
    params.set('autoplay', '1');
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

/**
 * Parses a YouTube URL into its canonical watch link, privacy-enhanced embed URL,
 * thumbnails, and optional start offset in seconds.
 */
export function parseYouTubeUrl(rawUrl: string | null | undefined): ParsedYouTubeUrl | null {
  const parsed = parseNormalizedYouTubeUrl(rawUrl);
  if (!parsed) return null;

  const videoId = extractVideoIdFromParsedUrl(parsed);
  if (!videoId) return null;

  let startSeconds =
    parseYouTubeTimestamp(parsed.searchParams.get('t')) ??
    parseYouTubeTimestamp(parsed.searchParams.get('start'));

  if (!startSeconds && parsed.hash) {
    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    startSeconds =
      parseYouTubeTimestamp(hashParams.get('t')) ??
      parseYouTubeTimestamp(hashParams.get('start'));
  }

  const canonicalParams = new URLSearchParams({ v: videoId });
  if (startSeconds) {
    canonicalParams.set('t', `${startSeconds}s`);
  }

  return {
    videoId,
    ...(startSeconds ? { startSeconds } : {}),
    canonicalUrl: `https://www.youtube.com/watch?${canonicalParams.toString()}`,
    embedUrl: buildYouTubeEmbedUrl(videoId, { startSeconds }),
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    highResThumbnailUrl: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
  };
}

/**
 * Locates and parses a YouTube URL on a SpaceObject by checking the built-in
 * `prop_youtube_url` field first, then scanning any `url`-typed schema property.
 */
export function findYouTubeUrlInObject(
  schema: ObjectTypeSchema,
  obj: SpaceObject,
): ParsedYouTubeUrl | null {
  const primary = obj.properties[YOUTUBE_URL_PROP_ID];
  if (typeof primary === 'string') {
    const parsed = parseYouTubeUrl(primary);
    if (parsed) return parsed;
  }

  for (const prop of schema.properties) {
    if (prop.type !== 'url' || prop.id === YOUTUBE_URL_PROP_ID) continue;
    const raw = obj.properties[prop.id];
    if (typeof raw === 'string') {
      const parsed = parseYouTubeUrl(raw);
      if (parsed) return parsed;
    }
  }

  return null;
}

/**
 * Formats an integer second count into `M:SS` or `H:MM:SS` for video timestamps.
 */
export function formatVideoTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const secStr = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${secStr}`;
  }
  return `${mins}:${secStr}`;
}
