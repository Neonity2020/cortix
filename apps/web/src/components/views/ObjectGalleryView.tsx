import { useVirtualizer } from '@tanstack/react-virtual';
import { Play, Plus, Youtube } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PropertyRenderer } from '@/components/properties/registry';
import { useResolvedImageUrl } from '@/components/properties/ImageCell';
import { useI18n } from '@/lib/i18n';
import { ObjectIcon } from '@/lib/icons';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import {
  YOUTUBE_CHANNEL_PROP_ID,
  YOUTUBE_DURATION_PROP_ID,
  YOUTUBE_TYPE_ID,
  findYouTubeUrlInObject,
  stripMarkdown,
  type ObjectTypeSchema,
  type PropertySchema,
  type SpaceObject,
} from '@cortix/core';

interface ObjectGalleryViewProps {
  schema: ObjectTypeSchema;
  objects: SpaceObject[];
  onCreateObject: () => Promise<void>;
}

function getColumnCount(width: number, capAtThree = false): number {
  // Book-like & YouTube galleries cap at 3 across so covers and 16:9
  // thumbnails keep comfortable proportions.
  if (capAtThree) {
    if (width >= 1024) return 3;
    if (width >= 640) return 2;
    return 1;
  }
  if (width >= 1280) return 4;
  if (width >= 1024) return 3;
  if (width >= 640) return 2;
  return 1;
}

export function ObjectGalleryView({
  schema,
  objects,
  onCreateObject,
}: ObjectGalleryViewProps) {
  const { t } = useI18n();
  const openPeek = useWorkspaceStore((s) => s.openPeek);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(3);

  const isBookLike = useMemo(
    () => schema.properties.some((p) => p.type === 'image'),
    [schema.properties],
  );
  const isYouTubeLike = schema.id === YOUTUBE_TYPE_ID;
  const capAtThree = isBookLike || isYouTubeLike;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCols(getColumnCount(el.clientWidth, capAtThree));
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setCols(getColumnCount(entry.contentRect.width, capAtThree));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [capAtThree]);

  const cardProperties = useMemo(
    () => schema.properties.filter((p) => p.isVisibleInCard),
    [schema.properties],
  );

  const rowChunks = useMemo(() => {
    const chunks: SpaceObject[][] = [];
    for (let i = 0; i < objects.length; i += cols) {
      chunks.push(objects.slice(i, i + cols));
    }
    return chunks;
  }, [objects, cols]);

  const rowVirtualizer = useVirtualizer({
    count: rowChunks.length,
    getScrollElement: () => scrollRef.current,
    // Card height + 16px row gap.
    estimateSize: () => (isYouTubeLike ? 328 : isBookLike ? 288 : 268),
    overscan: 4,
  });

  if (objects.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
        <div
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E7E5E0] dark:border-[#312F2A]"
          style={{ backgroundColor: `${schema.color}14` }}
        >
          <ObjectIcon icon={schema.icon} color={schema.color} size={22} />
        </div>
        <div className="text-sm font-medium text-[#1C1B18] dark:text-[#F2F0EB]">
          {t('gallery.noMatching', { name: schema.pluralName.toLowerCase() })}
        </div>
        <button
          type="button"
          onClick={() => void onCreateObject()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B18] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#33312C] dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]"
        >
          <Plus size={14} />
          <span>{t('toolbar.newObject', { name: schema.name })}</span>
        </button>
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto bg-[#FAF9F7]/60 p-4 md:p-6 dark:bg-[#161513]/80">
      <div
        className="relative w-full"
        style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const items = rowChunks[virtualRow.index] ?? [];
          return (
            <div
              key={virtualRow.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${virtualRow.start}px)`,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              }}
              className="grid gap-4 pb-4"
            >
              {items.map((obj) => (
                <GalleryCard
                  key={obj.id}
                  obj={obj}
                  schema={schema}
                  cardProperties={cardProperties}
                  onOpen={openPeek}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface GalleryCardProps {
  obj: SpaceObject;
  schema: ObjectTypeSchema;
  cardProperties: PropertySchema[];
  onOpen: (objectId: string) => void;
}

function GalleryCard({ obj, schema, cardProperties, onOpen }: GalleryCardProps) {
  const { t } = useI18n();

  // A usable cover image (uploaded image-field value, or a non-gradient
  // coverImage) turns the card into a "book": the full portrait cover sits
  // as a complete book to the right of the title instead of a cropped
  // banner across the top. Cards without one keep the classic banner layout.
  const coverProp = schema.properties.find((p) => p.type === 'image');
  const coverPropValue = coverProp ? obj.properties[coverProp.id] : undefined;
  const coverSrc =
    typeof coverPropValue === 'string' && coverPropValue
      ? coverPropValue
      : obj.coverImage && !obj.coverImage.startsWith('linear-gradient')
        ? obj.coverImage
        : undefined;
  const resolvedCoverUrl = useResolvedImageUrl(coverSrc ?? '');
  const isBookLayout = Boolean(coverSrc);
  const displayedProperties =
    isBookLayout && coverProp
      ? cardProperties.filter((p) => p.id !== coverProp.id)
      : cardProperties;
  const nonEmptyProperties = displayedProperties.filter((prop) => {
    const val = obj.properties[prop.id];
    return (
      val !== undefined &&
      val !== null &&
      val !== '' &&
      (!Array.isArray(val) || val.length > 0)
    );
  });

  const titleBlock = (
    <div className="mb-2 flex items-start gap-2">
      <div className="mt-0.5 shrink-0">
        <ObjectIcon icon={obj.icon ?? schema.icon} color={schema.color} size={16} />
      </div>
      <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[#1C1B18] group-hover:text-amber-800 dark:text-[#F2F0EB] dark:group-hover:text-amber-300">
        {obj.title || t('common.untitled')}
      </h3>
    </div>
  );

  const propertiesBlock =
    displayedProperties.length > 0 ? (
      <div
        className={`mt-auto overflow-hidden pt-1 ${isBookLayout ? 'space-y-2' : 'space-y-1.5'}`}
      >
        {nonEmptyProperties.slice(0, 4).map((prop) => {
          const val = obj.properties[prop.id];
          // Book layout: the cover rail narrows the text column, so stack
          // label over value and let the value use the full column width
          // instead of truncating names like the author against the rail.
          return isBookLayout ? (
            <div key={prop.id} className="flex flex-col gap-0.5">
              <span className="text-[10px] font-medium tracking-wide text-[#8C877C] uppercase dark:text-[#9E998E]">
                {prop.name}
              </span>
              <div className="w-full min-w-0">
                <PropertyRenderer
                  typeId={schema.id}
                  property={prop}
                  value={val}
                  mode="cell"
                  readOnly
                  onChange={() => {}}
                />
              </div>
            </div>
          ) : (
            <div key={prop.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="shrink-0 text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                {prop.name}
              </span>
              <div className="min-w-0 truncate">
                <PropertyRenderer
                  typeId={schema.id}
                  property={prop}
                  value={val}
                  mode="cell"
                  readOnly
                  onChange={() => {}}
                />
              </div>
            </div>
          );
        })}
      </div>
    ) : (
      <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-[#6E6A61] dark:text-[#A39E93]">
        {stripMarkdown(obj.plainBody) || t('gallery.noNotesYet')}
      </p>
    );

  const articleClassName = `group flex ${coverProp ? 'mx-auto h-[272px] w-full max-w-[880px]' : 'h-[252px]'} cursor-pointer overflow-hidden rounded-xl border border-[#E7E5E0] bg-white shadow-2xs transition hover:-translate-y-0.5 hover:border-[#C9C3B8] hover:shadow-md dark:border-[#312F2A] dark:bg-[#23221E] dark:hover:border-[#4D4A42]`;

  if (isBookLayout) {
    return (
      <article onClick={() => onOpen(obj.id)} className={articleClassName}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col p-3.5">
          {titleBlock}
          {propertiesBlock}
        </div>

        {/* Complete book cover, to the right of the title */}
        <div className="flex w-[clamp(120px,30%,160px)] shrink-0 items-center justify-center border-l border-[#EFECE6] bg-[#FAF9F7] dark:border-[#2A2824] dark:bg-[#201E1A]">
          <div className="relative aspect-[2/3] w-[84%] max-w-[132px] shrink-0 overflow-hidden rounded-l-[3px] rounded-r-md shadow-[0_3px_10px_rgba(0,0,0,0.18)] ring-1 ring-black/10 dark:ring-white/10">
            {resolvedCoverUrl ? (
              <img
                src={resolvedCoverUrl}
                alt={obj.title || ''}
                draggable={false}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center"
                style={{ backgroundColor: `${schema.color}26` }}
              >
                <ObjectIcon icon={schema.icon} color={schema.color} size={26} />
              </div>
            )}
            {/* Spine highlight */}
            <span className="pointer-events-none absolute inset-y-0 left-0 w-[7px] bg-gradient-to-r from-black/30 via-white/15 to-transparent" />
          </div>
        </div>
      </article>
    );
  }

  const ytVideo = findYouTubeUrlInObject(schema, obj);
  if (schema.id === YOUTUBE_TYPE_ID || ytVideo) {
    const channelVal = obj.properties[YOUTUBE_CHANNEL_PROP_ID];
    const channel = typeof channelVal === 'string' && channelVal.trim() ? channelVal.trim() : null;
    const durationVal = obj.properties[YOUTUBE_DURATION_PROP_ID];
    const duration =
      typeof durationVal === 'string' && durationVal.trim() ? durationVal.trim() : null;
    const ytExtraProps = nonEmptyProperties.filter(
      (p) => p.id !== YOUTUBE_CHANNEL_PROP_ID && p.id !== YOUTUBE_DURATION_PROP_ID,
    );

    return (
      <article
        onClick={() => onOpen(obj.id)}
        className="group flex h-[312px] cursor-pointer flex-col overflow-hidden rounded-xl border border-[#E7E5E0] bg-white shadow-2xs transition hover:-translate-y-0.5 hover:border-[#C9C3B8] hover:shadow-md dark:border-[#312F2A] dark:bg-[#23221E] dark:hover:border-[#4D4A42]"
      >
        <div className="relative aspect-video w-full shrink-0 overflow-hidden border-b border-[#EFECE6] bg-[#161513] dark:border-[#2A2824]">
          {ytVideo ? (
            <>
              <img
                src={ytVideo.thumbnailUrl}
                alt={obj.title || ''}
                draggable={false}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
              />
              <span className="pointer-events-none absolute inset-0 bg-black/10 transition group-hover:bg-black/25" />
              <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-10 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-xl bg-red-600/90 text-white shadow-md transition group-hover:scale-105 group-hover:bg-red-600">
                <Play size={18} fill="currentColor" className="ml-0.5" />
              </span>
            </>
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#FAF9F7] dark:bg-[#1C1B18]">
              <Youtube size={32} className="text-red-500/75" />
            </div>
          )}
          {duration && (
            <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
              {duration}
            </span>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-3">
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[#1C1B18] group-hover:text-red-700 dark:text-[#F2F0EB] dark:group-hover:text-red-400">
            {obj.title || t('common.untitled')}
          </h3>
          {channel && (
            <p className="mt-1 truncate text-xs text-[#6E6A61] dark:text-[#A39E93]">
              {channel}
            </p>
          )}
          {ytExtraProps.length > 0 && (
            <div className="mt-auto space-y-1 overflow-hidden pt-2">
              {ytExtraProps.slice(0, 2).map((prop) => (
                <div key={prop.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="shrink-0 text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                    {prop.name}
                  </span>
                  <div className="min-w-0 truncate">
                    <PropertyRenderer
                      typeId={schema.id}
                      property={prop}
                      value={obj.properties[prop.id]}
                      mode="cell"
                      readOnly
                      onChange={() => {}}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </article>
    );
  }

  return (
    <article onClick={() => onOpen(obj.id)} className={`${articleClassName} flex-col`}>
      {/* Cover image / accent banner */}
      {obj.coverImage ? (
        obj.coverImage.startsWith('linear-gradient') ? (
          <div
            className="h-24 w-full shrink-0 border-b border-[#EFECE6] dark:border-[#2A2824]"
            style={{ background: obj.coverImage }}
          />
        ) : (
          <img
            src={obj.coverImage}
            alt=""
            className="h-24 w-full shrink-0 border-b border-[#EFECE6] object-cover dark:border-[#2A2824]"
          />
        )
      ) : (
        <div className="h-2 w-full shrink-0" style={{ backgroundColor: `${schema.color}35` }} />
      )}

      <div className="flex min-h-0 flex-1 flex-col p-3.5">
        {titleBlock}
        {propertiesBlock}
      </div>
    </article>
  );
}
