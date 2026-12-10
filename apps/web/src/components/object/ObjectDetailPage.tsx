import { ChevronRight } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type { ObjectId } from '@cortix/core';
import { ObjectDetailContent } from './ObjectDetailContent';

interface ObjectDetailPageProps {
  objectId: ObjectId;
}

export function ObjectDetailPage({ objectId }: ObjectDetailPageProps) {
  const { t } = useI18n();
  const summariesById = useSchemaStore((s) => s.summariesById);
  const typesById = useSchemaStore((s) => s.typesById);
  const orderedTypeIds = useSchemaStore((s) => s.orderedTypeIds);
  const navigateToType = useWorkspaceStore((s) => s.navigateToType);
  const navigateToObjectFullPage = useWorkspaceStore((s) => s.navigateToObjectFullPage);

  const summary = summariesById[objectId];
  const typeSchema = summary ? typesById[summary.typeId] : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-[#1C1B18]">
      {/* Breadcrumb bar */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-[#EFECE6] bg-[#FAF9F7] px-6 py-2 text-xs text-[#6E6A61] dark:border-[#2A2824] dark:bg-[#161513] dark:text-[#A39E93]">
        <button
          type="button"
          onClick={() => navigateToType(typeSchema?.id ?? orderedTypeIds[0] ?? 'type_book')}
          className="font-medium hover:text-[#1C1B18] dark:hover:text-[#F2F0EB]"
        >
          Cortix
        </button>
        {typeSchema && (
          <>
            <ChevronRight size={13} />
            <button
              type="button"
              onClick={() => navigateToType(typeSchema.id)}
              className="font-medium hover:text-[#1C1B18] dark:hover:text-[#F2F0EB]"
            >
              {typeSchema.pluralName}
            </button>
          </>
        )}
        <ChevronRight size={13} />
        <span className="truncate font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
          {summary?.title || t('detail.objectFallback')}
        </span>
      </div>

      <div className="min-h-0 flex-1">
        <ObjectDetailContent
          key={objectId}
          objectId={objectId}
          isModal={false}
          onOpenObject={navigateToObjectFullPage}
        />
      </div>
    </div>
  );
}
