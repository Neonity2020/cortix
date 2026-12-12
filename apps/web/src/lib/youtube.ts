export interface YouTubeMetadata {
  title?: string;
  authorName?: string;
  thumbnailUrl?: string;
}

interface RawOEmbedResponse {
  title?: unknown;
  authorName?: unknown;
  author_name?: unknown;
  thumbnailUrl?: unknown;
  thumbnail_url?: unknown;
}

function parseMetadataPayload(data: RawOEmbedResponse | null | undefined): YouTubeMetadata | null {
  if (!data || typeof data !== 'object') return null;
  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined;
  const rawAuthor = data.authorName ?? data.author_name;
  const authorName =
    typeof rawAuthor === 'string' && rawAuthor.trim() ? rawAuthor.trim() : undefined;
  const rawThumb = data.thumbnailUrl ?? data.thumbnail_url;
  const thumbnailUrl =
    typeof rawThumb === 'string' && rawThumb.trim() ? rawThumb.trim() : undefined;

  if (!title && !authorName && !thumbnailUrl) return null;
  return { title, authorName, thumbnailUrl };
}

/**
 * Fetches YouTube video metadata (title, channel/author, thumbnail) via the local
 * oEmbed bridge first, falling back to YouTube's public oEmbed endpoint if the
 * app is hosted statically without the local middleware. Never throws; returns
 * `null` when offline or unreachable.
 */
export async function fetchYouTubeMetadata(canonicalUrl: string): Promise<YouTubeMetadata | null> {
  if (typeof fetch === 'undefined') return null;

  try {
    const localRes = await fetch(
      `/__cortix_youtube/oembed?url=${encodeURIComponent(canonicalUrl)}`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (localRes.ok) {
      const parsed = parseMetadataPayload((await localRes.json()) as RawOEmbedResponse);
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to direct oEmbed endpoint
  }

  try {
    const directRes = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!directRes.ok) return null;
    return parseMetadataPayload((await directRes.json()) as RawOEmbedResponse);
  } catch {
    return null;
  }
}
