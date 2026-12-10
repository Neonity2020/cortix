import * as Popover from '@radix-ui/react-popover';
import { format, isValid, parseISO } from 'date-fns';
import { Calendar as CalendarIcon, X } from 'lucide-react';
import { useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { formatDateValue } from '@cortix/core';
import type { PropertyConfigMap, PropertySchema } from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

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

  const parsedDate = strValue
    ? parseISO(strValue.length === 10 ? `${strValue}T00:00:00` : strValue)
    : undefined;
  const validSelected = parsedDate && isValid(parsedDate) ? parsedDate : undefined;

  const [timeStr, setTimeStr] = useState(() => {
    if (validSelected && strValue && strValue.includes('T')) {
      return format(validSelected, 'HH:mm');
    }
    return '09:00';
  });

  const formatted = formatDateValue(strValue, includeTime);

  const handleSelectDate = (date: Date | undefined) => {
    if (!date) {
      onChange(null);
      setOpen(false);
      return;
    }
    const dayIso = format(date, 'yyyy-MM-dd');
    if (includeTime) {
      onChange(`${dayIso}T${timeStr || '09:00'}`);
    } else {
      onChange(dayIso);
      setOpen(false);
    }
  };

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
            formatted ? 'text-[#1C1B18] dark:text-[#F2F0EB]' : 'text-[#A8A296] dark:text-[#6B675E]',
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
          <DayPicker
            mode="single"
            selected={validSelected}
            onSelect={handleSelectDate}
            defaultMonth={validSelected ?? new Date()}
          />

          {includeTime && (
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#EFECE6] pt-2 dark:border-[#2A2824]">
              <span className="text-xs text-[#6E6A61] dark:text-[#A39E93]">{t('cells.time')}</span>
              <input
                type="time"
                value={timeStr}
                onChange={(e) => {
                  const nextTime = e.target.value;
                  setTimeStr(nextTime);
                  const baseDay = validSelected
                    ? format(validSelected, 'yyyy-MM-dd')
                    : format(new Date(), 'yyyy-MM-dd');
                  onChange(`${baseDay}T${nextTime}`);
                }}
                className="rounded border border-[#E7E5E0] px-2 py-0.5 text-xs dark:border-[#312F2A]"
              />
            </div>
          )}

          <div className="mt-2 flex items-center justify-between border-t border-[#EFECE6] pt-2 dark:border-[#2A2824]">
            <button
              type="button"
              onClick={() => {
                const today = new Date();
                const dayIso = format(today, 'yyyy-MM-dd');
                onChange(includeTime ? `${dayIso}T${timeStr}` : dayIso);
                setOpen(false);
              }}
              className="rounded px-2 py-1 text-xs font-medium text-[#1C1B18] hover:bg-[#F2EFE9] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
            >
              {t('common.today')}
            </button>
            {strValue && (
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <X size={12} />
                {t('common.clear')}
              </button>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
