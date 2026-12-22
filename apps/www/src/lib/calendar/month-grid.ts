import { dateTimeFromParts } from '@shelkovo/format';

import type { MonthGridDay } from './month-grid.types';

export const buildMonthGridDays = (year: number, month: number): readonly MonthGridDay[] => {
  const first = dateTimeFromParts({ year, month, day: 1 });
  const monday = first.minus({ days: first.weekday - 1 });

  return Array.from({ length: 42 }, (_, index) => {
    const date = monday.plus({ days: index });
    return {
      id: date.toFormat('yyyy-MM-dd'),
      day: date.day,
      isInMonth: date.year === year && date.month === month
    };
  });
};
