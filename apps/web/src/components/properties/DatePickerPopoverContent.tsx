import 'react-day-picker/style.css';
import { format, isValid, parseISO } from 'date-fns';
import { X } from 'lucide-react';
import { useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { useI18n } from '@/lib/i18n';

interface DatePickerPopoverContentProps {
  strValue: string | null;
  includeTime: boolean;
  onChange: (nextValue: string | null) => void;
  onClose: () => void;
}

export default function DatePickerPopoverContent({
  strValue,
  includeTime,
  onChange,
  onClose,
}: DatePickerPopoverContentProps) {
  const { t } = useI18n();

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

  const handleSelectDate = (date: Date | undefined) => {
    if (!date) {
      onChange(null);
      onClose();
      return;
    }
    const dayIso = format(date, 'yyyy-MM-dd');
    if (includeTime) {
      onChange(`${dayIso}T${timeStr || '09:00'}`);
    } else {
      onChange(dayIso);
      onClose();
    }
  };

  return (
    <>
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
            onClose();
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
              onClose();
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <X size={12} />
            {t('common.clear')}
          </button>
        )}
      </div>
    </>
  );
}
