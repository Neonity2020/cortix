import { clsx, type ClassValue } from 'clsx';
import { format, isValid, parseISO } from 'date-fns';
import { twMerge } from 'tailwind-merge';
import { ulid } from 'ulid';
import type { PropertyConfigMap } from '@/types/schema';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function generateId(prefix?: string): string {
  const id = ulid();
  return prefix ? `${prefix}_${id}` : id;
}

export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  waitMs: number,
): T & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = ((...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn(...args);
    }, waitMs);
  }) as T & { cancel: () => void };

  debounced.cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
  return debounced;
}

export function formatNumberValue(
  value: number | null | undefined,
  config?: PropertyConfigMap['number'],
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '';
  }
  const formatType = config?.format ?? 'decimal';
  const precision =
    typeof config?.precision === 'number'
      ? Math.max(0, Math.min(6, config.precision))
      : formatType === 'integer'
        ? 0
        : formatType === 'currency'
          ? 2
          : undefined;

  if (formatType === 'currency') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: precision ?? 2,
      maximumFractionDigits: precision ?? 2,
    }).format(value);
  }

  if (formatType === 'integer') {
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 0,
    }).format(Math.round(value));
  }

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision ?? 4,
  }).format(value);
}

export function formatDateValue(
  value: string | null | undefined,
  includeTime?: boolean,
): string {
  if (!value) return '';
  try {
    const parsed = value.length === 10 ? parseISO(`${value}T00:00:00`) : parseISO(value);
    if (!isValid(parsed)) {
      return value;
    }
    return format(parsed, includeTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  } catch {
    return value;
  }
}

export function formatTimestamp(ts: number): string {
  try {
    return format(new Date(ts), 'yyyy-MM-dd HH:mm');
  } catch {
    return '';
  }
}
