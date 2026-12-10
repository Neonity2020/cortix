import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import type { PropertyConfigMap, PropertySchema } from '@cortix/core';

export interface PropertyEditorProps<T extends PropertySchema = PropertySchema> {
  property: T;
  value: unknown;
  mode: 'cell' | 'field';
  readOnly?: boolean;
  onChange: (nextValue: string | number | boolean | string[] | null) => void;
}

export function TextCell({
  property,
  value,
  mode,
  readOnly,
  onChange,
}: PropertyEditorProps<PropertySchema<'text'>>) {
  const { t } = useI18n();
  const strValue = typeof value === 'string' ? value : '';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(strValue);

  useEffect(() => {
    if (!editing) {
      setDraft(strValue);
    }
  }, [strValue, editing]);

  const placeholder =
    (property.config as PropertyConfigMap['text'])?.placeholder ||
    (mode === 'field' ? t('common.empty') : '');

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed !== strValue) {
      onChange(trimmed === '' ? null : trimmed);
    }
  };

  if (readOnly) {
    return (
      <span
        className={cn(
          'block truncate text-xs',
          strValue ? 'text-[#4A4740] dark:text-[#C5C0B6]' : 'text-[#A8A296] dark:text-[#6B675E]',
        )}
      >
        {strValue || '—'}
      </span>
    );
  }

  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(strValue);
            setEditing(false);
          }
        }}
        className={cn(
          'w-full rounded bg-white text-[#1C1B18] focus:outline-none dark:bg-[#1C1B18] dark:text-[#F2F0EB]',
          mode === 'cell'
            ? 'h-full px-1.5 py-0.5 text-[13px] ring-1 ring-[#1C1B18] dark:ring-[#F2F0EB]'
            : 'border border-[#1C1B18] px-2 py-1 text-sm dark:border-[#F2F0EB]',
        )}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(strValue);
        setEditing(true);
      }}
      className={cn(
        'w-full truncate text-left transition',
        mode === 'cell'
          ? 'h-full rounded px-1.5 py-1 text-[13px] hover:bg-[#F2EFE9]/70 dark:hover:bg-[#2C2A25]/70'
          : 'rounded-md px-2 py-1 text-sm hover:bg-[#F9F8F6] dark:hover:bg-[#262420]',
        strValue ? 'text-[#1C1B18] dark:text-[#F2F0EB]' : 'text-[#A8A296] dark:text-[#6B675E]',
      )}
      title={strValue || undefined}
    >
      {strValue || placeholder || '—'}
    </button>
  );
}
