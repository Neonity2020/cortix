import * as Popover from '@radix-ui/react-popover';
import { ArrowDown, ArrowUp, ArrowUpDown, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import type { ObjectTypeSchema } from '@cortix/core';
import type { SortRule } from '@cortix/core';

interface SortBuilderProps {
  schema: ObjectTypeSchema;
  sorts: SortRule[];
  onChange: (sorts: SortRule[]) => void;
}

export function SortBuilder({ schema, sorts, onChange }: SortBuilderProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  const addSort = () => {
    const used = new Set(sorts.map((s) => s.propertyId));
    const candidates = ['title', ...schema.properties.map((p) => p.id), 'updatedAt', 'createdAt'];
    const nextProp = candidates.find((id) => !used.has(id)) ?? 'title';
    onChange([...sorts, { propertyId: nextProp, direction: 'asc' }]);
  };

  const updateSort = (idx: number, patch: Partial<SortRule>) => {
    onChange(sorts.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const removeSort = (idx: number) => {
    onChange(sorts.filter((_, i) => i !== idx));
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition',
            sorts.length > 0
              ? 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
              : 'border-[#E7E5E0] bg-white text-[#4A4740] hover:bg-[#F9F8F6] dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#C5C0B6] dark:hover:bg-[#262420]',
          )}
        >
          <ArrowUpDown size={13} />
          <span>{t('sort.label')}</span>
          {sorts.length > 0 && (
            <span className="rounded-full bg-sky-200/80 px-1.5 text-[10px] font-semibold dark:bg-sky-900/70">
              {sorts.length}
            </span>
          )}
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-96 max-w-[94vw] rounded-xl border border-[#E7E5E0] bg-white p-3.5 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">{t('sort.heading')}</span>
            {sorts.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="inline-flex items-center gap-1 text-[11px] text-[#6E6A61] hover:text-red-600 dark:text-[#A39E93] dark:hover:text-red-400"
              >
                <X size={12} />
                {t('common.clearAll')}
              </button>
            )}
          </div>

          <div className="space-y-2">
            {sorts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E7E5E0] py-4 text-center text-xs text-[#8C877C] dark:border-[#312F2A] dark:text-[#9E998E]">
                {t('sort.empty')}
              </div>
            ) : (
              sorts.map((sort, idx) => (
                <div key={`${sort.propertyId}-${idx}`} className="flex items-center gap-1.5">
                  <span className="w-5 text-center text-[11px] font-medium text-[#8C877C] dark:text-[#9E998E]">
                    {idx + 1}.
                  </span>

                  <select
                    value={sort.propertyId}
                    onChange={(e) => updateSort(idx, { propertyId: e.target.value })}
                    className="h-7 min-w-0 flex-1 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                  >
                    <option value="title">{t('common.title')}</option>
                    {schema.properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    <option value="createdAt">{t('common.createdAt')}</option>
                    <option value="updatedAt">{t('common.updatedAt')}</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      updateSort(idx, {
                        direction: sort.direction === 'asc' ? 'desc' : 'asc',
                      })
                    }
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E7E5E0] bg-[#FAF9F7] px-2 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
                  >
                    {sort.direction === 'asc' ? (
                      <>
                        <ArrowUp size={12} />
                        <span>{t('common.asc')}</span>
                      </>
                    ) : (
                      <>
                        <ArrowDown size={12} />
                        <span>{t('common.desc')}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => removeSort(idx)}
                    className="rounded p-1 text-[#8C877C] hover:bg-red-50 hover:text-red-600 dark:text-[#9E998E] dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    aria-label={t('sort.removeSort')}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={addSort}
            className="mt-3 inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
          >
            <Plus size={13} />
            <span>{t('sort.addSort')}</span>
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
