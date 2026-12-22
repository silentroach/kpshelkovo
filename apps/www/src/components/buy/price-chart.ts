import type { ParcelPriceObservation } from '@/lib/parcels/types';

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
    x: (index * 100) / (history.length - 1),
    y: max === min ? 50 : ((max - price) * 100) / (max - min)
  }));
  return {
    min,
    max,
    points,
    line: points.map(({ x, y }) => `${x},${y}`).join(' ')
  };
};
