import * as Checkbox from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PropertySchema } from '@/types/schema';
import type { PropertyEditorProps } from './TextCell';

export function CheckboxCell({
  value,
  mode,
  readOnly,
  onChange,
}: PropertyEditorProps<PropertySchema<'checkbox'>>) {
  const checked = value === true;

  if (readOnly) {
    return (
      <span
        className={cn(
          'inline-flex h-4 w-4 items-center justify-center rounded border',
          checked
            ? 'border-[#1C1B18] bg-[#1C1B18] text-white'
            : 'border-[#D5D1C8] bg-white',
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
          'flex h-4 w-4 items-center justify-center rounded border transition focus:outline-none focus:ring-2 focus:ring-[#1C1B18]/20',
          checked
            ? 'border-[#1C1B18] bg-[#1C1B18] text-white'
            : 'border-[#C9C3B8] bg-white hover:border-[#8C877C]',
        )}
        aria-label="Toggle checkbox"
      >
        <Checkbox.Indicator>
          <Check size={12} strokeWidth={2.5} />
        </Checkbox.Indicator>
      </Checkbox.Root>
    </div>
  );
}
