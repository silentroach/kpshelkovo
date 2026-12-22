import type { BuyDetail, BuyRow, BuySummary } from './types';

export const loadDetail = async (row: BuySummary): Promise<BuyRow> => {
  const response = await fetch(`/buy/details/${row.parcel.code}.json`, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(String(response.status));
  }
  const detail: BuyDetail = await response.json();
  if (detail.code !== row.parcel.code) {
    throw new Error(detail.code);
  }
  return {
    ...row,
    offer:
      row.offer.source === 'private'
        ? row.offer
        : { ...row.offer, history: detail.history.map(([on, price]) => ({ on, price })) },
    scheme: {
      ...row.scheme,
      labelM: detail.labelM,
      sides: detail.sides.map(([start, end, lengthM]) => ({ start, end, lengthM })),
      neighbors: detail.neighbors.map(([code, rings, status]) => ({ code, rings, status }))
    }
  };
};
