import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildCalendarMonthGrid,
  formatDailyDateHeading,
  parseDateKey,
} from '@cortix/core';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';

interface MiniCalendarProps {
  selectedDateKey: string;
  todayKey: string;
  populatedDateKeys: Set<string>;
  onSelectDate: (dateKey: string) => void;
}

const WEEKDAYS_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const WEEKDAYS_ZH = ['一', '二', '三', '四', '五', '六', '日'];

export function MiniCalendar({
  selectedDateKey,
  todayKey,
  populatedDateKeys,
  onSelectDate,
}: MiniCalendarProps) {
  const { locale, t } = useI18n();
  const parsedSelected = parseDateKey(selectedDateKey) ?? new Date();

  const [viewYear, setViewYear] = useState(parsedSelected.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsedSelected.getMonth());

  // Sync displayed calendar month when selectedDateKey jumps to a different month
  useEffect(() => {
    const d = parseDateKey(selectedDateKey);
    if (!d) return;
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }, [selectedDateKey]);

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const monthHeader = useMemo(() => {
    const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
    return formatDailyDateHeading(key, locale).monthLabel;
  }, [viewYear, viewMonth, locale]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const weekdays = locale === 'zh' ? WEEKDAYS_ZH : WEEKDAYS_EN;

  return (
    <div className="rounded-xl border border-[#E7E5E0] bg-white p-3 dark:border-[#312F2A] dark:bg-[#21201C]">
      {/* Month header */}
      <div className="mb-2.5 flex items-center justify-between gap-1">
        <span className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
          {monthHeader}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label={t('daily.prevMonth')}
            title={t('daily.prevMonth')}
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => onSelectDate(todayKey)}
            className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
          >
            {t('common.today')}
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label={t('daily.nextMonth')}
            title={t('daily.nextMonth')}
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Weekday headers */}
      <div className="mb-1 grid grid-cols-7 text-center">
        {weekdays.map((day) => (
          <div
            key={day}
            className="py-0.5 text-[10px] font-medium text-[#9E998E] dark:text-[#7D786E]"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Days grid */}
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((cell) => {
          const isSelected = cell.dateKey === selectedDateKey;
          const isToday = cell.dateKey === todayKey;
          const hasNote = populatedDateKeys.has(cell.dateKey);

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDate(cell.dateKey)}
              aria-current={isSelected ? 'date' : undefined}
              className={cn(
                'relative mx-auto flex h-8 w-8 flex-col items-center justify-center rounded-lg text-xs tabular-nums transition',
                isSelected
                  ? 'bg-[#1C1B18] font-semibold text-white dark:bg-[#F2F0EB] dark:text-[#1C1B18]'
                  : isToday
                    ? 'bg-amber-50 font-semibold text-amber-800 ring-1 ring-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-700/70'
                    : cell.inCurrentMonth
                      ? 'text-[#1C1B18] hover:bg-[#F2EFE9] dark:text-[#E6E2D9] dark:hover:bg-[#2E2C27]'
                      : 'text-[#B9B3A6] hover:bg-[#FAF9F7] dark:text-[#57544D] dark:hover:bg-[#262420]',
              )}
            >
              <span className="leading-none">{cell.dayOfMonth}</span>
              <span
                className={cn(
                  'mt-0.5 h-1 w-1 rounded-full',
                  hasNote
                    ? isSelected
                      ? 'bg-amber-400 dark:bg-amber-600'
                      : 'bg-amber-500 dark:bg-amber-400'
                    : 'bg-transparent',
                )}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
