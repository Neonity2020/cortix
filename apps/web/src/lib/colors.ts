import type { SelectOptionColor } from '@cortix/core';

export interface ColorStyle {
  label: string;
  pillBg: string;
  pillText: string;
  pillBorder: string;
  dot: string;
  hex: string;
}

export const PALETTE_COLORS: Record<SelectOptionColor, ColorStyle> = {
  gray: {
    label: 'Gray',
    pillBg: 'bg-stone-100 dark:bg-stone-800/80',
    pillText: 'text-stone-700 dark:text-stone-300',
    pillBorder: 'border-stone-200 dark:border-stone-700',
    dot: 'bg-stone-500',
    hex: '#78716C',
  },
  red: {
    label: 'Red',
    pillBg: 'bg-red-50 dark:bg-red-950/50',
    pillText: 'text-red-700 dark:text-red-300',
    pillBorder: 'border-red-200 dark:border-red-900/60',
    dot: 'bg-red-500',
    hex: '#EF4444',
  },
  orange: {
    label: 'Orange',
    pillBg: 'bg-orange-50 dark:bg-orange-950/50',
    pillText: 'text-orange-700 dark:text-orange-300',
    pillBorder: 'border-orange-200 dark:border-orange-900/60',
    dot: 'bg-orange-500',
    hex: '#F97316',
  },
  amber: {
    label: 'Amber',
    pillBg: 'bg-amber-50 dark:bg-amber-950/50',
    pillText: 'text-amber-700 dark:text-amber-300',
    pillBorder: 'border-amber-200 dark:border-amber-900/60',
    dot: 'bg-amber-500',
    hex: '#D97706',
  },
  green: {
    label: 'Green',
    pillBg: 'bg-emerald-50 dark:bg-emerald-950/50',
    pillText: 'text-emerald-700 dark:text-emerald-300',
    pillBorder: 'border-emerald-200 dark:border-emerald-900/60',
    dot: 'bg-emerald-500',
    hex: '#10B981',
  },
  blue: {
    label: 'Blue',
    pillBg: 'bg-sky-50 dark:bg-sky-950/50',
    pillText: 'text-sky-700 dark:text-sky-300',
    pillBorder: 'border-sky-200 dark:border-sky-900/60',
    dot: 'bg-sky-500',
    hex: '#0EA5E9',
  },
  purple: {
    label: 'Purple',
    pillBg: 'bg-violet-50 dark:bg-violet-950/50',
    pillText: 'text-violet-700 dark:text-violet-300',
    pillBorder: 'border-violet-200 dark:border-violet-900/60',
    dot: 'bg-violet-500',
    hex: '#8B5CF6',
  },
  pink: {
    label: 'Pink',
    pillBg: 'bg-pink-50 dark:bg-pink-950/50',
    pillText: 'text-pink-700 dark:text-pink-300',
    pillBorder: 'border-pink-200 dark:border-pink-900/60',
    dot: 'bg-pink-500',
    hex: '#EC4899',
  },
};

export const PALETTE_COLOR_KEYS = Object.keys(PALETTE_COLORS) as SelectOptionColor[];

export function getColorStyle(color?: string): ColorStyle {
  if (color && color in PALETTE_COLORS) {
    return PALETTE_COLORS[color as SelectOptionColor];
  }
  return PALETTE_COLORS.gray;
}

export const TYPE_COLOR_SWATCHES = [
  '#D97706', // Amber
  '#0EA5E9', // Sky Blue
  '#10B981', // Emerald
  '#8B5CF6', // Violet
  '#EC4899', // Pink
  '#EF4444', // Red
  '#F97316', // Orange
  '#57534E', // Stone
];
