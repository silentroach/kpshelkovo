import { dateTimeFromISO } from '@shelkovo/format';

import type { ContentDate } from '@/lib/content-date/types';

export const placeClosureDateIso = (date: ContentDate): string =>
  date.hasTime ? date.iso : `${date.year}-${date.month}-${date.day}`;

export const getPlaceClosureEndMs = (date: ContentDate): number =>
  date.hasTime
    ? date.at.valueOf()
    : dateTimeFromISO(placeClosureDateIso(date)).plus({ days: 1 }).startOf('day').toMillis();
