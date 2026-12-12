import * as Popover from '@radix-ui/react-popover';
import { Check, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { objectRepo } from '@cortix/db';
import { ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type {
  ObjectId,
  ObjectSummary,
  PropertyConfigMap,
  PropertySchema,
} from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

interface RelationCellProps extends PropertyEditorProps<PropertySchema<'relation'>> {
  onOpenObject?: (objectId: ObjectId) => void;
}

export function RelationCell({
  property,
  value,
  mode,
  readOnly,
  onChange,
  onOpenObject,
}: RelationCellProps) {
  const { t } = useI18n();
  const summariesById = useSchemaStore((s) => s.summariesById);
  const typesById = useSchemaStore((s) => s.typesById);
  const upsertSummary = useSchemaStore((s) => s.upsertSummary);
  const refreshCounts = useSchemaStore((s) => s.refreshCounts);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const openPeek = useWorkspaceStore((s) => s.openPeek);

  const config = property.config as PropertyConfigMap['relation'];
  const targetType = typesById[config.targetTypeId];

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<ObjectSummary[]>([]);
  const [creating, setCreating] = useState(false);

  const selectedIds: string[] = Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];

  useEffect(() => {
    if (!open || !config.targetTypeId) return;
    let active = true;
    void objectRepo.searchByType(config.targetTypeId, query, 40).then((rows) => {
      if (active) setCandidates(rows);
    });
    return () => {
      active = false;
    };
  }, [open, query, config.targetTypeId]);

  const handleOpenTarget = (targetId: ObjectId) => {
    if (onOpenObject) {
      onOpenObject(targetId);
    } else {
      openPeek(targetId);
    }
  };

  const toggleTarget = (targetId: ObjectId) => {
    if (!config.allowMultiple) {
      const next = selectedIds[0] === targetId ? [] : [targetId];
      onChange(next.length > 0 ? next : null);
      setOpen(false);
      return;
    }
    if (selectedIds.includes(targetId)) {
      const next = selectedIds.filter((id) => id !== targetId);
      onChange(next.length > 0 ? next : []);
    } else {
      onChange([...selectedIds, targetId]);
    }
  };

  const handleCreateAndLink = async () => {
    const trimmed = query.trim();
    if (!trimmed || !targetType || creating) return;
    setCreating(true);
    try {
      const created = await objectRepo.createObject(
        {
          spaceId: targetType.spaceId,
          typeId: targetType.id,
          title: trimmed,
          icon: targetType.icon,
        },
        targetType,
      );
      upsertSummary({
        id: created.id,
        typeId: created.typeId,
        title: created.title,
        icon: created.icon,
      });
      await refreshCounts();
      bumpDataVersion();

      if (config.allowMultiple) {
        onChange([...selectedIds, created.id]);
      } else {
        onChange([created.id]);
        setOpen(false);
      }
      setQuery('');
    } finally {
      setCreating(false);
    }
  };

  const exactMatchExists =
    !query.trim() ||
    candidates.some((c) => c.title.toLowerCase() === query.trim().toLowerCase());

  const renderPills = (interactive: boolean) => {
    if (selectedIds.length === 0) {
      return (
        <span className="text-xs text-[#A8A296] dark:text-[#6B675E]">
          {readOnly
            ? '—'
            : mode === 'field'
              ? t('cells.linkTarget', { name: targetType?.name ?? t('detail.objectFallback') })
              : '—'}
        </span>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-1">
        {selectedIds.map((id) => {
          const summary = summariesById[id];
          const label = summary?.title || t('common.untitled');
          const icon = summary?.icon ?? targetType?.icon;

          return (
            <span
              key={id}
              onClick={(e) => {
                if (interactive) {
                  e.stopPropagation();
                  handleOpenTarget(id);
                }
              }}
              className={cn(
                'inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border border-[#E7E5E0] bg-[#FAF9F7] px-1.5 py-0.5 text-[11px] font-medium text-[#1C1B18] dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#F2F0EB]',
                interactive && 'cursor-pointer hover:border-[#C9C3B8] hover:bg-[#F2EFE9] dark:hover:border-[#4D4A42] dark:hover:bg-[#2C2A25]',
              )}
              title={label}
            >
              <ObjectIcon icon={icon} color={targetType?.color} size={12} />
              <span className="min-w-0 max-w-[140px] truncate">{label}</span>
              {interactive && !readOnly && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = selectedIds.filter((x) => x !== id);
                    onChange(next.length > 0 ? next : []);
                  }}
                  className="rounded p-0.5 text-[#8C877C] hover:bg-[#E7E5E0] hover:text-[#1C1B18] dark:text-[#9E998E] dark:hover:bg-[#35332D] dark:hover:text-[#F2F0EB]"
                  aria-label={t('cells.unlinkTarget', { label })}
                >
                  <X size={10} />
                </button>
              )}
            </span>
          );
        })}
      </div>
    );
  };

  if (readOnly) {
    return renderPills(false);
  }

  return (
    <div
      className={cn(
        'group flex w-full items-center justify-between gap-1',
        mode === 'cell' ? 'min-h-[30px] px-1.5 py-0.5' : 'min-h-[32px] px-2 py-1',
      )}
    >
      <div className="min-w-0 flex-1">{renderPills(true)}</div>

      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery('');
        }}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            className={cn(
              'shrink-0 rounded p-1 text-[#8C877C] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#9E998E] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]',
              selectedIds.length === 0
                ? 'opacity-70 max-md:opacity-100 md:group-hover:opacity-100'
                : 'opacity-0 max-md:opacity-100 md:group-hover:opacity-100',
            )}
            title={t('cells.linkTargetTitle', {
              name: targetType?.name ?? t('detail.objectFallback'),
            })}
          >
            <Plus size={13} />
          </button>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={4}
            className="z-50 w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-2 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
          >
            <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-medium text-[#6E6A61] dark:text-[#A39E93]">
              <span>
                {t('cells.linkHeading', {
                  name: targetType?.pluralName ?? t('sidebar.objectsFallback'),
                })}
              </span>
              <span>{config.allowMultiple ? t('cells.multiple') : t('cells.single')}</span>
            </div>

            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim() && !exactMatchExists) {
                  e.preventDefault();
                  void handleCreateAndLink();
                }
              }}
              placeholder={t('cells.searchOrCreateObject', {
                name: targetType?.name ?? t('detail.objectFallback').toLowerCase(),
              })}
              className="mb-1.5 w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-2.5 py-1.5 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:bg-white focus:outline-none dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB] dark:focus:bg-[#1C1B18]"
            />

            <div className="max-h-52 space-y-0.5 overflow-y-auto">
              {candidates.map((item) => {
                const selected = selectedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleTarget(item.id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition hover:bg-[#F2EFE9] dark:hover:bg-[#2C2A25]',
                      selected && 'bg-[#F9F8F6] font-medium dark:bg-[#161513]',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ObjectIcon
                        icon={item.icon ?? targetType?.icon}
                        color={targetType?.color}
                        size={14}
                      />
                      <span className="truncate text-[#1C1B18] dark:text-[#F2F0EB]">
                        {item.title || t('common.untitled')}
                      </span>
                    </span>
                    {selected && <Check size={13} className="shrink-0 text-[#1C1B18] dark:text-[#F2F0EB]" />}
                  </button>
                );
              })}

              {query.trim() && !exactMatchExists && targetType && (
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreateAndLink()}
                  className="flex w-full items-center gap-1.5 rounded-lg bg-amber-50/70 px-2 py-1.5 text-left text-xs font-medium text-[#1C1B18] hover:bg-amber-100/70 dark:bg-amber-950/40 dark:text-[#F2F0EB] dark:hover:bg-amber-950/70"
                >
                  <Plus size={13} className="shrink-0 text-amber-600" />
                  <span className="truncate">
                    {t('cells.createAndLink', {
                      type: targetType.name,
                      query: query.trim(),
                    })}
                  </span>
                </button>
              )}

              {candidates.length === 0 && !query.trim() && (
                <div className="px-2 py-3 text-center text-xs text-[#8C877C] dark:text-[#9E998E]">
                  {t('cells.noObjectsYet', {
                    name: targetType?.pluralName ?? t('sidebar.objectsFallback').toLowerCase(),
                  })}
                </div>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
