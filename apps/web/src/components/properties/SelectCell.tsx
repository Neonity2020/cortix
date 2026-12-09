import * as Popover from '@radix-ui/react-popover';
import { Check, Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getColorStyle } from '@/lib/colors';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { useSchemaStore } from '@/stores/useSchemaStore';
import type {
  ObjectTypeId,
  PropertyConfigMap,
  PropertySchema,
  SelectOption,
} from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

interface SelectCellProps extends PropertyEditorProps<PropertySchema<'select' | 'multi_select'>> {
  typeId: ObjectTypeId;
}

export function SelectCell({
  typeId,
  property,
  value,
  mode,
  readOnly,
  onChange,
}: SelectCellProps) {
  const { t } = useI18n();
  const isMulti = property.type === 'multi_select';
  const addSelectOption = useSchemaStore((s) => s.addSelectOption);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const options: SelectOption[] =
    (property.config as PropertyConfigMap['select'] | PropertyConfigMap['multi_select'])
      ?.options ?? [];

  const optionMap = useMemo(() => {
    const map = new Map<string, SelectOption>();
    for (const opt of options) {
      map.set(opt.id, opt);
    }
    return map;
  }, [options]);

  const selectedIds: string[] = isMulti
    ? Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string')
      : []
    : typeof value === 'string' && value
      ? [value]
      : [];

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const exactMatchExists = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return options.some((o) => o.label.toLowerCase() === q);
  }, [options, query]);

  const toggleOption = (optionId: string) => {
    if (!isMulti) {
      const next = selectedIds[0] === optionId ? null : optionId;
      onChange(next);
      setOpen(false);
      return;
    }
    if (selectedIds.includes(optionId)) {
      const next = selectedIds.filter((id) => id !== optionId);
      onChange(next.length > 0 ? next : []);
    } else {
      onChange([...selectedIds, optionId]);
    }
  };

  const handleCreateOption = async () => {
    const trimmed = query.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const created = await addSelectOption(typeId, property.id, trimmed);
      setQuery('');
      if (isMulti) {
        onChange(
          selectedIds.includes(created.id) ? selectedIds : [...selectedIds, created.id],
        );
      } else {
        onChange(created.id);
        setOpen(false);
      }
    } finally {
      setCreating(false);
    }
  };

  const renderBadges = (interactiveRemove: boolean) => {
    if (selectedIds.length === 0) {
      return (
        <span className="text-xs text-[#A8A296]">
          {readOnly ? '—' : mode === 'field' ? t('cells.selectPrompt') : '—'}
        </span>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-1">
        {selectedIds.map((id) => {
          const opt = optionMap.get(id);
          if (!opt) return null;
          const style = getColorStyle(opt.color);
          return (
            <span
              key={opt.id}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight',
                style.pillBg,
                style.pillText,
                style.pillBorder,
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
              <span className="max-w-[130px] truncate">{opt.label}</span>
              {interactiveRemove && isMulti && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = selectedIds.filter((x) => x !== opt.id);
                    onChange(next.length > 0 ? next : []);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      const next = selectedIds.filter((x) => x !== opt.id);
                      onChange(next.length > 0 ? next : []);
                    }
                  }}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-black/10"
                  aria-label={t('cells.removeLabel', { label: opt.label })}
                >
                  <X size={10} />
                </span>
              )}
            </span>
          );
        })}
      </div>
    );
  };

  if (readOnly) {
    return renderBadges(false);
  }

  return (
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
            'flex w-full items-center text-left transition',
            mode === 'cell'
              ? 'min-h-[30px] rounded px-1.5 py-0.5 hover:bg-[#F2EFE9]/70'
              : 'min-h-[32px] rounded-md px-2 py-1 hover:bg-[#F9F8F6]',
          )}
        >
          {renderBadges(true)}
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-50 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-2 shadow-xl"
        >
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim() && !exactMatchExists) {
                e.preventDefault();
                void handleCreateOption();
              }
            }}
            placeholder={t('cells.searchOrCreateOption')}
            className="mb-1.5 w-full rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-2.5 py-1.5 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:bg-white focus:outline-none"
          />

          <div className="max-h-48 space-y-0.5 overflow-y-auto">
            {filteredOptions.map((opt) => {
              const selected = selectedIds.includes(opt.id);
              const style = getColorStyle(opt.color);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleOption(opt.id)}
                  className={cn(
                    'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition hover:bg-[#F2EFE9]',
                    selected && 'bg-[#F9F8F6]',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                      style.pillBg,
                      style.pillText,
                      style.pillBorder,
                    )}
                  >
                    <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
                    {opt.label}
                  </span>
                  {selected && <Check size={13} className="text-[#1C1B18]" />}
                </button>
              );
            })}

            {query.trim() && !exactMatchExists && (
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreateOption()}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-[#1C1B18] hover:bg-amber-50"
              >
                <Plus size={13} className="text-amber-600" />
                <span>{t('cells.createLabel', { label: query.trim() })}</span>
              </button>
            )}

            {filteredOptions.length === 0 && !query.trim() && (
              <div className="px-2 py-3 text-center text-xs text-[#8C877C]">
                {t('cells.emptyOptionsHint')}
              </div>
            )}
          </div>

          {!isMulti && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="mt-1.5 w-full rounded-lg border-t border-[#EFECE6] px-2 py-1 text-left text-xs text-[#6E6A61] hover:bg-[#F9F8F6] hover:text-red-600"
            >
              {t('cells.clearSelection')}
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
