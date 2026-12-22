import { describe, expect, it } from 'vitest';

import { buildMonthGridDays } from '../month-grid';

describe('buildMonthGridDays', () => {
  it.each([
    [2024, 2, '2024-01-29', '2024-03-10', 29],
    [2026, 2, '2026-01-26', '2026-03-08', 28],
    [2026, 1, '2025-12-29', '2026-02-08', 31],
    [2025, 12, '2025-12-01', '2026-01-11', 31]
  ])('covers six Monday-to-Sunday weeks for %i-%i', (year, month, start, end, count) => {
    const days = buildMonthGridDays(year, month);
    expect([days.length, days.at(0)?.id, days.at(-1)?.id]).toEqual([42, start, end]);
    expect(days.filter((day) => day.isInMonth).map((day) => day.day)).toEqual(
      Array.from({ length: count }, (_, index) => index + 1)
    );
  });
});
