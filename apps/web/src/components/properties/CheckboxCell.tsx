import * as Checkbox from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import type { PropertySchema } from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

export function CheckboxCell({
  value,
  mode,
  readOnly,
  onChange,
}: PropertyEditorProps<PropertySchema<'checkbox'>>) {
  const { t } = useI18n();
  const checked = value === true;

  if (readOnly) {
    return (
      <span
        className={cn(
          'inline-flex h-4 w-4 items-center justify-center rounded border',
          checked
            ? 'border-[#1C1B18] bg-[#1C1B18] text-white dark:border-[#F2F0EB] dark:bg-[#F2F0EB] dark:text-[#1C1B18]'
            : 'border-[#D5D1C8] bg-white dark:border-[#46433C] dark:bg-[#1C1B18]',
        )}
      >
        {checked && <Check size={11} strokeWidth={2.5} />}
      </span>
    );
  }

  return (
    <div
      className={cn(
        'flex items-center',
        mode === 'cell' ? 'h-full justify-center px-1.5' : 'px-2 py-1',
      )}
    >
      <Checkbox.Root
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
        className={cn(
          'flex h-4 w-4 items-center justify-center rounded border transition focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/20 dark:focus:ring-[#F2F0EB]/25',
          checked
            ? 'border-[#1C1B18] bg-[#1C1B18] text-white dark:border-[#F2F0EB] dark:bg-[#F2F0EB] dark:text-[#1C1B18]'
            : 'border-[#C9C3B8] bg-white hover:border-[#8C877C] dark:border-[#46433C] dark:bg-[#1C1B18] dark:hover:border-[#6B675E]',
        )}
        aria-label={t('cells.toggleCheckbox')}
      >
        <Checkbox.Indicator>
          <Check size={12} strokeWidth={2.5} />
        </Checkbox.Indicator>
      </Checkbox.Root>
    </div>
  );
}
