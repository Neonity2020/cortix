import { ExternalLink, Loader2, Play, RefreshCw, X, Youtube } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import {
  buildYouTubeEmbedUrl,
  formatVideoTimestamp,
  type ParsedYouTubeUrl,
} from '@cortix/core';

interface YouTubePlayerCardProps {
  video: ParsedYouTubeUrl;
  title?: string;
  syncing?: boolean;
  syncError?: string | null;
  onSyncMetadata?: () => void;
}

export function YouTubePlayerCard({
  video,
  title,
  syncing = false,
  syncError = null,
  onSyncMetadata,
}: YouTubePlayerCardProps) {
  const { t } = useI18n();
  const [playing, setPlaying] = useState(false);
  const [thumbSrc, setThumbSrc] = useState(video.highResThumbnailUrl);

  useEffect(() => {
    setPlaying(false);
    setThumbSrc(video.highResThumbnailUrl);
  }, [video.videoId, video.highResThumbnailUrl]);

  const embedSrc = buildYouTubeEmbedUrl(video.videoId, {
    startSeconds: video.startSeconds,
    autoplay: true,
  });

  return (
    <section className="overflow-hidden rounded-xl border border-[#E7E5E0] bg-white dark:border-[#312F2A] dark:bg-[#21201C]">
      <div className="relative aspect-video w-full bg-[#11100E]">
        {playing ? (
          <iframe
            src={embedSrc}
            title={title || 'YouTube'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={t('youtube.playVideo')}
            className="group relative block h-full w-full cursor-pointer overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <img
              src={thumbSrc}
              alt={title || 'YouTube'}
              onError={() => {
                if (thumbSrc !== video.thumbnailUrl) {
                  setThumbSrc(video.thumbnailUrl);
                }
              }}
              onLoad={(e) => {
                // YouTube serves a 120x90 gray placeholder when maxresdefault is unavailable
                if (
                  e.currentTarget.naturalWidth <= 120 &&
                  thumbSrc !== video.thumbnailUrl
                ) {
                  setThumbSrc(video.thumbnailUrl);
                }
              }}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-black/10 transition group-hover:from-black/65" />
            <span className="absolute top-1/2 left-1/2 flex h-14 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl bg-red-600/95 text-white shadow-lg transition group-hover:scale-105 group-hover:bg-red-600">
              <Play size={26} fill="currentColor" className="ml-0.5" />
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F2EFE9] px-3.5 py-2 dark:border-[#2A2824]">
        <div className="flex min-w-0 items-center gap-2 text-xs text-[#6E6A61] dark:text-[#A39E93]">
          <Youtube size={14} className="shrink-0 text-red-600 dark:text-red-400" />
          <span className="truncate font-mono text-[11px]">{video.videoId}</span>
          {video.startSeconds ? (
            <span className="rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[11px] font-medium text-[#4A4740] dark:bg-[#2C2A25] dark:text-[#C5C0B6]">
              {t('youtube.startsAt', { time: formatVideoTimestamp(video.startSeconds) })}
            </span>
          ) : null}
          {syncError && (
            <span className="truncate text-[11px] text-amber-700 dark:text-amber-400">
              {syncError}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {playing && (
            <button
              type="button"
              onClick={() => setPlaying(false)}
              className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#4A4740] transition hover:bg-[#F9F8F6] hover:text-[#1C1B18] dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#C5C0B6] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
            >
              <X size={12} />
              <span>{t('youtube.closePlayer')}</span>
            </button>
          )}
          {onSyncMetadata && (
            <button
              type="button"
              onClick={onSyncMetadata}
              disabled={syncing}
              className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#4A4740] transition hover:bg-[#F9F8F6] hover:text-[#1C1B18] disabled:opacity-50 dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#C5C0B6] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
            >
              {syncing ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <RefreshCw size={12} />
              )}
              <span>
                {syncing ? t('youtube.fetchingMetadata') : t('youtube.fetchMetadata')}
              </span>
            </button>
          )}
          <a
            href={video.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#F9F8F6] dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
          >
            <span>{t('youtube.watchOnYouTube')}</span>
            <ExternalLink size={11} className="opacity-70" />
          </a>
        </div>
      </div>
    </section>
  );
}
