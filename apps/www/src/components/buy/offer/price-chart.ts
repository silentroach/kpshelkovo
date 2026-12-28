import { money } from '@/components/buy/format';
import type { ParcelPriceObservation } from '@/lib/parcels/types';

export const priceDate = (on: string) => on.split('-').reverse().join('.');

const priceChange = (from: number, to: number) => {
  const amount = to - from;
  const sign = amount < 0 ? '−' : amount > 0 ? '+' : '';
  const percent = (Math.abs(amount) * 100) / from;
  const percentage = percent.toLocaleString(
    'ru-RU',
    percent < 0.01 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 }
  );
  return `${sign}${money(Math.abs(amount))} (${sign}${percentage} %)`;
};

export const priceChart = (history: readonly ParcelPriceObservation[]) => {
  if (history.length < 2) {
    return;
  }

  const prices = history.map(({ price }) => price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  // По горизонтали идём по наблюдениям: даже в один день у каждой цены своя кнопка.
  const points = history.map(({ on, price }, index) => ({
    on,
    price,
    change: index ? priceChange(history[index - 1]!.price, price) : undefined,
    x: (index * 100) / (history.length - 1),
    y: max === min ? 50 : ((max - price) * 100) / (max - min)
  }));
  return {
    min,
    max,
    total: priceChange(history[0]!.price, history.at(-1)!.price),
    lastChangeOn: points.findLast(
      (point, index) => index > 0 && points[index - 1]!.price !== point.price
    )?.on,
    points,
    line: points.map(({ x, y }) => `${x},${y}`).join(' ')
  };
};
