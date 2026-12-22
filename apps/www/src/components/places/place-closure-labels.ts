import { formatDate } from '@shelkovo/format';

import type { PlaceClosure } from '@/lib/places/types';

const dateWithTime = (iso: string, date: string): string => {
  const time = iso.slice(11, 16);
  return time ? `${time} ${date}` : date;
};

export const formatPlaceClosureLabel = (
  closure: PlaceClosure,
  buildDate: Date,
  active: boolean
): string => {
  const { startIso, endIso } = closure;
  const startDate = formatDate(startIso, buildDate);
  const prefix = active ? 'Временно закрыто ' : '';
  const from = active ? 'с' : 'С';
  const start = dateWithTime(startIso, startDate);
  if (!endIso) {
    return `${prefix}${from} ${start}`;
  }

  const startTime = startIso.slice(11, 16);
  const endTime = endIso.slice(11, 16);
  const endDate = formatDate(endIso, buildDate);
  if (startDate === endDate) {
    if (startTime && endTime) {
      return `${prefix}${startDate}, с ${startTime} до ${endTime}`;
    }
    if (!startTime && !endTime) {
      return `${prefix}${active ? 'на ' : ''}${startDate}`;
    }
  }

  if (!active && !startTime && !endTime && startIso.slice(0, 7) === endIso.slice(0, 7)) {
    return `${Number(startIso.slice(8, 10))}–${endDate} включительно`;
  }

  return endTime
    ? `${prefix}${from} ${start} до ${endTime} ${endDate}`
    : `${prefix}${from} ${start} по ${endDate} включительно`;
};
