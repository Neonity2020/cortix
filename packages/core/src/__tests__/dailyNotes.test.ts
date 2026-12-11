import { describe, expect, it } from 'vitest';
import {
  buildCalendarMonthGrid,
  buildDailyNoteTemplate,
  dailyNoteIdForDate,
  dateKeyFromDailyNoteId,
  formatDailyDateHeading,
  formatLocalDateKey,
  getLocalDayRangeMs,
  getRelativeDayLabel,
  isValidDateKey,
  parseDateKey,
  shiftDateKey,
} from '../dailyNotes';

describe('dailyNotes helpers', () => {
  it('validates and parses local YYYY-MM-DD date keys strictly', () => {
    expect(isValidDateKey('2026-04-17')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true); // leap year
    expect(isValidDateKey('2026-02-29')).toBe(false); // non-leap year
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('not-a-date')).toBe(false);

    const parsed = parseDateKey('2026-04-17');
    expect(parsed).not.toBeNull();
    expect(formatLocalDateKey(parsed!)).toBe('2026-04-17');
  });

  it('maps deterministically between dateKey and dailyNoteId', () => {
    expect(dailyNoteIdForDate('2026-04-17')).toBe('daily_2026-04-17');
    expect(dateKeyFromDailyNoteId('daily_2026-04-17')).toBe('2026-04-17');
    expect(dateKeyFromDailyNoteId('daily_invalid')).toBeNull();
    expect(dateKeyFromDailyNoteId('obj_123')).toBeNull();
  });

  it('shifts dates accurately across month and year boundaries', () => {
    expect(shiftDateKey('2026-04-30', 1)).toBe('2026-05-01');
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDateKey('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('builds a Monday-first 42-cell calendar month grid', () => {
    // April 2026 starts on Wednesday (offset 2 from Monday) and has 30 days
    const grid = buildCalendarMonthGrid(2026, 3);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toEqual({
      dateKey: '2026-03-30',
      dayOfMonth: 30,
      inCurrentMonth: false,
    });
    expect(grid[2]).toEqual({
      dateKey: '2026-04-01',
      dayOfMonth: 1,
      inCurrentMonth: true,
    });
    expect(grid.filter((c) => c.inCurrentMonth)).toHaveLength(30);
  });

  it('formats localized headings, relative badges, day ranges, and templates', () => {
    const zh = formatDailyDateHeading('2026-04-17', 'zh');
    expect(zh.fullDate).toBe('2026年4月17日');
    expect(zh.monthLabel).toBe('2026年4月');

    expect(getRelativeDayLabel('2026-04-17', '2026-04-17', 'zh')).toBe('今天');
    expect(getRelativeDayLabel('2026-04-16', '2026-04-17', 'zh')).toBe('昨天');
    expect(getRelativeDayLabel('2026-04-18', '2026-04-17', 'en')).toBe('Tomorrow');
    expect(getRelativeDayLabel('2026-04-10', '2026-04-17', 'en')).toBeNull();

    const range = getLocalDayRangeMs('2026-04-17');
    expect(range).not.toBeNull();
    expect(range!.endMs - range!.startMs).toBe(24 * 60 * 60 * 1000 - 1);

    expect(buildDailyNoteTemplate('zh')).toContain('## 今日聚焦');
    expect(buildDailyNoteTemplate('en')).toContain('## Focus Today');
  });
});
