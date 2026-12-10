import { useVirtualizer } from '@tanstack/react-virtual';
import { Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PropertyRenderer } from '@/components/properties/registry';
import { useI18n } from '@/lib/i18n';
import { ObjectIcon } from '@/lib/icons';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { stripMarkdown, type ObjectTypeSchema, type SpaceObject } from '@cortix/core';

interface ObjectGalleryViewProps {
  schema: ObjectTypeSchema;
  objects: SpaceObject[];
  onCreateObject: () => Promise<void>;
}

function getColumnCount(width: number): number {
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

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCols(getColumnCount(el.clientWidth));
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setCols(getColumnCount(entry.contentRect.width));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
    estimateSize: () => 228,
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
              }}
              className="grid grid-cols-1 gap-4 pb-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {items.map((obj) => (
                <article
                  key={obj.id}
                  onClick={() => openPeek(obj.id)}
                  className="group flex h-[212px] cursor-pointer flex-col overflow-hidden rounded-xl border border-[#E7E5E0] bg-white shadow-2xs transition hover:-translate-y-0.5 hover:border-[#C9C3B8] hover:shadow-md dark:border-[#312F2A] dark:bg-[#23221E] dark:hover:border-[#4D4A42]"
                >
                  {/* Cover image / accent banner */}
                  {obj.coverImage ? (
                    obj.coverImage.startsWith('linear-gradient') ? (
                      <div
                        className="h-20 w-full shrink-0 border-b border-[#EFECE6] dark:border-[#2A2824]"
                        style={{ background: obj.coverImage }}
                      />
                    ) : (
                      <img
                        src={obj.coverImage}
                        alt=""
                        className="h-20 w-full shrink-0 border-b border-[#EFECE6] object-cover dark:border-[#2A2824]"
                      />
                    )
                  ) : (
                    <div
                      className="h-2 w-full shrink-0"
                      style={{ backgroundColor: `${schema.color}35` }}
                    />
                  )}

                  <div className="flex min-h-0 flex-1 flex-col p-3.5">
                    <div className="mb-2 flex items-start gap-2">
                      <div className="mt-0.5 shrink-0">
                        <ObjectIcon
                          icon={obj.icon ?? schema.icon}
                          color={schema.color}
                          size={16}
                        />
                      </div>
                      <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[#1C1B18] group-hover:text-amber-800 dark:text-[#F2F0EB] dark:group-hover:text-amber-300">
                        {obj.title || t('common.untitled')}
                      </h3>
                    </div>

                    {cardProperties.length > 0 ? (
                      <div className="mt-auto space-y-1.5 overflow-hidden pt-1">
                        {cardProperties.slice(0, 4).map((prop) => {
                          const val = obj.properties[prop.id];
                          if (
                            val === undefined ||
                            val === null ||
                            (Array.isArray(val) && val.length === 0)
                          ) {
                            return null;
                          }
                          return (
                            <div
                              key={prop.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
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
                    )}
                  </div>
                </article>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
