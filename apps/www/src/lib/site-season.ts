import { dateTimeFromISO } from '@shelkovo/format';

export const isWinterSeason = (date: Date): boolean => {
  const month = dateTimeFromISO(date.toISOString()).month;
  return month >= 11 || month <= 3;
};
