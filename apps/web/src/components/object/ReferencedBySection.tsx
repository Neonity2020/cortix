import { ArrowUpRight, Link2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { objectRepo } from '@cortix/db';
import { ObjectIcon } from '@/lib/icons';
import { useI18n } from '@/lib/i18n';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type { BacklinkReference, ObjectId, ObjectTypeId } from '@cortix/core';

interface ReferencedBySectionProps {
  objectId: ObjectId;
  onOpenObject: (objectId: ObjectId) => void;
}

export function ReferencedBySection({
  objectId,
  onOpenObject,
}: ReferencedBySectionProps) {
  const { t } = useI18n();
  const typesById = useSchemaStore((s) => s.typesById);
  const dataVersion = useWorkspaceStore((s) => s.dataVersion);

  const [refs, setRefs] = useState<BacklinkReference[]>([]);
  const [loading, setLoading] = useState(true);
  const loadedForIdRef = useRef<ObjectId | null>(null);

  useEffect(() => {
    let active = true;
    if (loadedForIdRef.current !== objectId) {
      setLoading(true);
    }
    void objectRepo.getReferencedBy(objectId, typesById).then((rows) => {
      if (active) {
        loadedForIdRef.current = objectId;
        setRefs(rows);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [objectId, typesById, dataVersion]);

  const grouped = useMemo(() => {
    const groups = new Map<ObjectTypeId, BacklinkReference[]>();
    for (const ref of refs) {
      const list = groups.get(ref.sourceTypeId) ?? [];
      list.push(ref);
      groups.set(ref.sourceTypeId, list);
    }
    return Array.from(groups.entries());
  }, [refs]);

  return (
    <section className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7]/70 p-4">
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#6E6A61] uppercase">
          <Link2 size={13} />
          <span>{t('backlinks.heading', { count: refs.length })}</span>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-[#8C877C]">{t('backlinks.loading')}</div>
      ) : grouped.length === 0 ? (
        <div className="text-xs text-[#8C877C]">{t('backlinks.empty')}</div>
      ) : (
        <div className="space-y-3">
          {grouped.map(([sourceTypeId, items]) => {
            const sourceType = typesById[sourceTypeId];
            return (
              <div key={sourceTypeId}>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#4A4740]">
                  <ObjectIcon
                    icon={sourceType?.icon}
                    color={sourceType?.color}
                    size={13}
                  />
                  <span>
                    {sourceType?.pluralName ?? sourceTypeId} ({items.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {items.map((ref) => (
                    <button
                      key={`${ref.sourceObject.id}-${ref.propertyId}`}
                      type="button"
                      onClick={() => onOpenObject(ref.sourceObject.id)}
                      className="group flex items-center justify-between gap-2 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-2 text-left transition hover:border-[#C9C3B8] hover:bg-[#FAF9F7]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <ObjectIcon
                          icon={ref.sourceObject.icon ?? sourceType?.icon}
                          color={sourceType?.color}
                          size={14}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#1C1B18]">
                            {ref.sourceObject.title || t('common.untitled')}
                          </div>
                          <div className="truncate text-[10px] text-[#8C877C]">
                            {t('backlinks.via', { name: ref.propertyName })}
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight
                        size={13}
                        className="shrink-0 text-[#A8A296] transition group-hover:text-[#1C1B18]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
