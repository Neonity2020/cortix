import * as Popover from '@radix-ui/react-popover';
import { Calendar as CalendarIcon } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { formatDateValue } from '@cortix/core';
import type { PropertyConfigMap, PropertySchema } from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

const DatePickerPopoverContent = lazy(() => import('./DatePickerPopoverContent'));

export function DateCell({
  property,
  value,
  mode,
  readOnly,
  onChange,
}: PropertyEditorProps<PropertySchema<'date'>>) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const includeTime = Boolean(
    (property.config as PropertyConfigMap['date'])?.includeTime,
  );
  const strValue = typeof value === 'string' && value ? value : null;
  const formatted = formatDateValue(strValue, includeTime);

  if (readOnly) {
    return formatted ? (
      <span className="inline-flex items-center gap-1 rounded-md bg-[#F2EFE9] px-1.5 py-0.5 text-[11px] font-medium text-[#4A4740] dark:bg-[#2C2A25] dark:text-[#C5C0B6]">
        <CalendarIcon size={11} className="text-[#6E6A61] dark:text-[#A39E93]" />
        {formatted}
      </span>
    ) : (
      <span className="text-xs text-[#A8A296] dark:text-[#6B675E]">—</span>
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cn(
            'flex w-full items-center gap-1.5 truncate text-left transition',
            mode === 'cell'
              ? 'h-full rounded px-1.5 py-1 text-[13px] hover:bg-[#F2EFE9]/70 dark:hover:bg-[#2C2A25]/70'
              : 'rounded-md px-2 py-1 text-sm hover:bg-[#F9F8F6] dark:hover:bg-[#262420]',
            formatted
              ? 'text-[#1C1B18] dark:text-[#F2F0EB]'
              : 'text-[#A8A296] dark:text-[#6B675E]',
          )}
        >
          {formatted ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#F2EFE9]/80 px-1.5 py-0.5 text-xs font-medium text-[#1C1B18] dark:bg-[#2C2A25] dark:text-[#F2F0EB]">
              <CalendarIcon size={11} className="text-[#6E6A61] dark:text-[#A39E93]" />
              {formatted}
            </span>
          ) : (
            <span>{mode === 'field' ? t('cells.pickDate') : '—'}</span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 max-w-[calc(100vw-1rem)] overflow-x-auto rounded-xl border border-[#E7E5E0] bg-white p-3 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
        >
          {open && (
            <Suspense
              fallback={
                <div className="flex h-[290px] w-[260px] items-center justify-center text-xs text-[#8C877C] dark:text-[#9E998E]">
                  ...
                </div>
              }
            >
              <DatePickerPopoverContent
                strValue={strValue}
                includeTime={includeTime}
                onChange={onChange}
                onClose={() => setOpen(false)}
              />
            </Suspense>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
