import { ExternalLink, Globe, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import {
  formatUrlDisplay,
  normalizeUrl,
  type PropertyConfigMap,
  type PropertySchema,
} from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

export function UrlCell({
  property,
  value,
  mode,
  readOnly,
  onChange,
}: PropertyEditorProps<PropertySchema<'url'>>) {
  const { t } = useI18n();
  const rawValue = typeof value === 'string' ? value : '';
  const safeHref = rawValue ? normalizeUrl(rawValue) : null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawValue);
  const [invalid, setInvalid] = useState(false);
  const committedRef = useRef(false);

  useEffect(() => {
    if (!editing) {
      setDraft(rawValue);
      setInvalid(false);
    }
  }, [rawValue, editing]);

  const placeholder =
    (property.config as PropertyConfigMap['url'])?.placeholder ||
    (mode === 'field' ? 'https://...' : '');

  const startEditing = () => {
    committedRef.current = false;
    setDraft(rawValue);
    setInvalid(false);
    setEditing(true);
  };

  const commitFromEnter = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      committedRef.current = true;
      setInvalid(false);
      setEditing(false);
      if (rawValue !== '') onChange(null);
      return;
    }
    const normalized = normalizeUrl(trimmed);
    if (!normalized) {
      setInvalid(true);
      return;
    }
    committedRef.current = true;
    setInvalid(false);
    setEditing(false);
    if (normalized !== rawValue) {
      onChange(normalized);
    }
  };

  const commitFromBlur = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    const trimmed = draft.trim();
    if (!trimmed) {
      setInvalid(false);
      setEditing(false);
      if (rawValue !== '') onChange(null);
      return;
    }
    const normalized = normalizeUrl(trimmed);
    setInvalid(false);
    setEditing(false);
    if (!normalized) {
      setDraft(rawValue);
      return;
    }
    if (normalized !== rawValue) {
      onChange(normalized);
    }
  };

  if (readOnly) {
    if (!safeHref) {
      return <span className="text-xs text-[#A8A296]">—</span>;
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="inline-flex max-w-full items-center gap-1 rounded-md bg-sky-50/80 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-100 hover:underline"
        title={safeHref}
      >
        <Globe size={11} className="shrink-0" />
        <span className="truncate">{formatUrlDisplay(safeHref)}</span>
      </a>
    );
  }

  if (editing) {
    return (
      <div className="relative flex w-full flex-col">
        <input
          type="text"
          inputMode="url"
          autoFocus
          value={draft}
          placeholder={placeholder || t('propertyConfig.urlPlaceholderHint')}
          onChange={(e) => {
            setDraft(e.target.value);
            if (invalid) setInvalid(false);
          }}
          onBlur={commitFromBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitFromEnter();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              committedRef.current = true;
              setDraft(rawValue);
              setInvalid(false);
              setEditing(false);
            }
          }}
          className={cn(
            'w-full rounded bg-white text-[#1C1B18] focus:outline-none',
            mode === 'cell'
              ? 'h-full px-1.5 py-0.5 text-[13px] ring-1'
              : 'border px-2 py-1 text-sm',
            invalid
              ? 'border-red-500 ring-red-500'
              : 'border-[#1C1B18] ring-[#1C1B18]',
          )}
          aria-invalid={invalid}
        />
        {invalid && (
          <span className="mt-0.5 text-[10px] font-medium text-red-600">
            {t('cells.invalidUrl')}
          </span>
        )}
      </div>
    );
  }

  if (!safeHref) {
    return (
      <button
        type="button"
        onClick={startEditing}
        className={cn(
          'w-full truncate text-left text-[#A8A296] transition',
          mode === 'cell'
            ? 'h-full rounded px-1.5 py-1 text-[13px] hover:bg-[#F2EFE9]/70'
            : 'rounded-md px-2 py-1 text-sm hover:bg-[#F9F8F6]',
        )}
      >
        {placeholder || '—'}
      </button>
    );
  }

  return (
    <div
      onClick={startEditing}
      className={cn(
        'group/url flex w-full cursor-pointer items-center justify-between gap-1.5 transition',
        mode === 'cell'
          ? 'h-full rounded px-1.5 py-1 text-[13px] hover:bg-[#F2EFE9]/70'
          : 'rounded-md px-2 py-1 text-sm hover:bg-[#F9F8F6]',
      )}
    >
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="inline-flex min-w-0 items-center gap-1 text-sky-700 hover:text-sky-900 hover:underline"
        title={safeHref}
      >
        <Globe size={12} className="shrink-0 text-sky-600" />
        <span className="truncate">{formatUrlDisplay(safeHref)}</span>
        <ExternalLink size={11} className="shrink-0 opacity-70" />
      </a>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          startEditing();
        }}
        className="hidden shrink-0 rounded p-1 text-[#8C877C] hover:bg-[#E7E5E0] hover:text-[#1C1B18] max-md:inline-flex md:group-hover/url:inline-flex"
        title={t('cells.editUrl')}
        aria-label={t('cells.editUrl')}
      >
        <Pencil size={11} />
      </button>
    </div>
  );
}
