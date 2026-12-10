import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { formatNumberValue } from '@cortix/core';
import type { PropertyConfigMap, PropertySchema } from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

export function NumberCell({
  property,
  value,
  mode,
  readOnly,
  onChange,
}: PropertyEditorProps<PropertySchema<'number'>>) {
  const { t } = useI18n();
  const numValue = typeof value === 'number' && Number.isFinite(value) ? value : null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(numValue !== null ? String(numValue) : '');

  useEffect(() => {
    if (!editing) {
      setDraft(numValue !== null ? String(numValue) : '');
    }
  }, [numValue, editing]);

  const config = property.config as PropertyConfigMap['number'];
  const formatted = formatNumberValue(numValue, config);

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      if (numValue !== null) onChange(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(numValue !== null ? String(numValue) : '');
      return;
    }
    if (parsed !== numValue) {
      onChange(parsed);
    }
  };

  if (readOnly) {
    return (
      <span
        className={cn(
          'inline-block font-mono text-xs tabular-nums',
          formatted ? 'font-medium text-[#1C1B18] dark:text-[#F2F0EB]' : 'text-[#A8A296] dark:text-[#6B675E]',
        )}
      >
        {formatted || '—'}
      </span>
    );
  }

  if (editing) {
    return (
      <input
        type="number"
        step="any"
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(numValue !== null ? String(numValue) : '');
            setEditing(false);
          }
        }}
        className={cn(
          'w-full rounded bg-white text-[#1C1B18] tabular-nums focus:outline-none dark:bg-[#1C1B18] dark:text-[#F2F0EB]',
          mode === 'cell'
            ? 'h-full px-1.5 py-0.5 text-right text-[13px] ring-1 ring-[#1C1B18] dark:ring-[#F2F0EB]'
            : 'border border-[#1C1B18] px-2 py-1 text-sm dark:border-[#F2F0EB]',
        )}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(numValue !== null ? String(numValue) : '');
        setEditing(true);
      }}
      className={cn(
        'w-full truncate tabular-nums transition',
        mode === 'cell'
          ? 'h-full rounded px-1.5 py-1 text-right text-[13px] hover:bg-[#F2EFE9]/70 dark:hover:bg-[#2C2A25]/70'
          : 'rounded-md px-2 py-1 text-left text-sm hover:bg-[#F9F8F6] dark:hover:bg-[#262420]',
        formatted ? 'font-medium text-[#1C1B18] dark:text-[#F2F0EB]' : 'text-[#A8A296] dark:text-[#6B675E]',
      )}
    >
      {formatted || (mode === 'field' ? t('common.empty') : '—')}
    </button>
  );
}
