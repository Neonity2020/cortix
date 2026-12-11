/**
 * Pure date-key and calendar helpers for Cortix Daily Notes (日志模式).
 * Uses local calendar dates (`YYYY-MM-DD`) to avoid UTC off-by-one shifts.
 */

export const DAILY_NOTE_TYPE_ID = 'type_daily_note';
export const DAILY_NOTE_DATE_PROP_ID = 'prop_daily_date';
export const DAILY_NOTE_MOOD_PROP_ID = 'prop_daily_mood';
export const DAILY_NOTE_TAGS_PROP_ID = 'prop_daily_tags';
export const DAILY_NOTE_ID_PREFIX = 'daily_';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface CalendarDayCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
}

/**
 * Formats a Date into a local `YYYY-MM-DD` key.
 */
export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a strict local `YYYY-MM-DD` date key into a local midnight Date,
 * returning `null` if invalid (including impossible dates like `2026-02-30`).
 */
export function parseDateKey(dateKey: string): Date | null {
  const match = DATE_KEY_RE.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function isValidDateKey(dateKey: string): boolean {
  return parseDateKey(dateKey) !== null;
}

export function dailyNoteIdForDate(dateKey: string): string {
  return `${DAILY_NOTE_ID_PREFIX}${dateKey}`;
}

export function dateKeyFromDailyNoteId(id: string): string | null {
  if (!id.startsWith(DAILY_NOTE_ID_PREFIX)) return null;
  const candidate = id.slice(DAILY_NOTE_ID_PREFIX.length);
  return isValidDateKey(candidate) ? candidate : null;
}

/**
 * Shifts a `YYYY-MM-DD` date key by `deltaDays` (positive or negative).
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseDateKey(dateKey) ?? new Date();
  const next = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate() + deltaDays,
  );
  return formatLocalDateKey(next);
}

/**
 * Returns the local start-of-day and end-of-day epoch timestamps (ms) for a `YYYY-MM-DD` key.
 */
export function getLocalDayRangeMs(dateKey: string): { startMs: number; endMs: number } | null {
  const start = parseDateKey(dateKey);
  if (!start) return null;
  const nextDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  return {
    startMs: start.getTime(),
    endMs: nextDay.getTime() - 1,
  };
}

/**
 * Builds a Monday-first 6-week (42-cell) calendar grid for the given year & 0-indexed month.
 */
export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number,
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Convert JS Sun=0..Sat=6 into Mon=0..Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i,
    );
    cells.push({
      dateKey: formatLocalDateKey(d),
      dayOfMonth: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
    });
  }
  return cells;
}

/**
 * Returns human-friendly date heading and weekday for Daily Notes UI.
 */
export function formatDailyDateHeading(
  dateKey: string,
  locale: 'en' | 'zh',
): { fullDate: string; weekday: string; monthLabel: string } {
  const date = parseDateKey(dateKey);
  if (!date) {
    return { fullDate: dateKey, weekday: '', monthLabel: '' };
  }

  const localeTag = locale === 'zh' ? 'zh-CN' : 'en-US';
  const weekday = new Intl.DateTimeFormat(localeTag, { weekday: 'long' }).format(date);
  const fullDate =
    locale === 'zh'
      ? `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
      : new Intl.DateTimeFormat('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }).format(date);
  const monthLabel =
    locale === 'zh'
      ? `${date.getFullYear()}年${date.getMonth() + 1}月`
      : new Intl.DateTimeFormat('en-US', {
          month: 'long',
          year: 'numeric',
        }).format(date);

  return { fullDate, weekday, monthLabel };
}

/**
 * Returns localized relative day badge (`Today` / `Yesterday` / `Tomorrow`) if within ±1 day.
 */
export function getRelativeDayLabel(
  dateKey: string,
  todayKey: string,
  locale: 'en' | 'zh',
): string | null {
  if (dateKey === todayKey) return locale === 'zh' ? '今天' : 'Today';
  if (dateKey === shiftDateKey(todayKey, -1)) {
    return locale === 'zh' ? '昨天' : 'Yesterday';
  }
  if (dateKey === shiftDateKey(todayKey, 1)) {
    return locale === 'zh' ? '明天' : 'Tomorrow';
  }
  return null;
}

/**
 * Default Markdown journal template with tri-state tasks for quick daily capture.
 */
export function buildDailyNoteTemplate(locale: 'en' | 'zh'): string {
  if (locale === 'zh') {
    return [
      '## 今日聚焦',
      '',
      '- [ ] ',
      '- [ ] ',
      '- [ ] ',
      '',
      '## 随手记录',
      '',
      '',
      '## 今日复盘',
      '',
      '- 进展与收获：',
      '- 明日首要事项：',
    ].join('\n');
  }

  return [
    '## Focus Today',
    '',
    '- [ ] ',
    '- [ ] ',
    '- [ ] ',
    '',
    '## Notes & Capture',
    '',
    '',
    '## Daily Review',
    '',
    '- Highlights: ',
    '- Top priority tomorrow: ',
  ].join('\n');
}
